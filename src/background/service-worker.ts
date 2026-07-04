import { buildProductDetailUrl, buildReviewUrl, buildSearchUrl } from "../lib/amazon";
import { analyzeProducts, answerQuestion, extractIntent } from "../lib/claude";
import { getDisplayProducts } from "../lib/display";
import type {
  OffscreenRequest,
  OffscreenResponse,
  ProgressBroadcast,
  UserMessageRequest,
  UserMessageResponse,
} from "../lib/messages";
import { getConversation, saveConversation } from "../lib/storage";
import type {
  Conversation,
  ExtractedIntent,
  Message,
  Product,
  Review,
  SearchSession,
} from "../lib/types";

const REVIEW_FETCH_STAGGER_MS = 100;
const MAX_PRODUCTS = 7;
const MAX_REVIEWS_PER_PRODUCT = 8;

// Without this, clicking the toolbar icon does nothing and the side panel
// can only be opened via the right-click context menu. Runs every time the
// service worker wakes up — idempotent, safe to call repeatedly.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((err) => {
  console.error("Failed to set side panel behavior:", err);
});

// Eagerly warm up the offscreen document on every service worker wake-up.
// Without this, the first query creates the document and immediately sends it
// a parse message — but the offscreen script may not have finished loading its
// onMessage listener yet, causing the response to be undefined and the search
// to return zero candidates ("no good matches"). Pre-creating it here gives the
// script time to load before the first user message arrives.
ensureOffscreenDocument().catch(() => {});

let creatingOffscreen: Promise<void> | null = null;

async function ensureOffscreenDocument(): Promise<void> {
  const existing = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  if (existing.length > 0) return;

  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen
      .createDocument({
        url: "offscreen.html",
        reasons: [chrome.offscreen.Reason.DOM_PARSER],
        justification: "Parse Amazon.in search/review HTML with DOMParser (unavailable in the service worker).",
      })
      .then(() => undefined);
  }
  await creatingOffscreen;
  creatingOffscreen = null;
}

async function requestOffscreenParse(request: OffscreenRequest): Promise<OffscreenResponse> {
  await ensureOffscreenDocument();
  return chrome.runtime.sendMessage(request);
}

async function fetchHtml(url: string): Promise<string> {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) throw new Error(`Fetch failed (${response.status}): ${url}`);
  return response.text();
}

// Best-effort UI update — there may be no sidepanel listening (closed, or
// the user hasn't opened it), in which case sendMessage rejects. That's fine,
// the final assistant_message/error response still reaches the caller via
// the user_message request's own sendResponse.
function broadcastProgress(text: string): void {
  chrome.runtime.sendMessage({ type: "progress", text } satisfies ProgressBroadcast).catch(() => {});
}

async function fetchReviews(asin: string): Promise<Review[]> {
  const html = await fetchHtml(buildReviewUrl(asin));
  const response = await requestOffscreenParse({
    target: "offscreen",
    type: "parse_reviews",
    html,
    maxReviews: MAX_REVIEWS_PER_PRODUCT,
  });
  return response.type === "parse_reviews" ? response.reviews : [];
}

async function fetchProductSpecs(asin: string): Promise<Record<string, string>> {
  const html = await fetchHtml(buildProductDetailUrl(asin));
  const response = await requestOffscreenParse({ target: "offscreen", type: "parse_product_specs", html });
  return response.type === "parse_product_specs" ? response.specs : {};
}

// Fetches reviews and specs concurrently per product (not sequentially) to
// bound the latency cost of the added specs fetch to roughly "whichever of
// the two is slower," not their sum. Staggered 200ms per product across the
// whole batch, same as before.
async function fetchProductDetailsStaggered(
  products: Product[],
  onProgress: (done: number, total: number) => void,
): Promise<Product[]> {
  const total = products.length;
  let done = 0;

  const tasks = products.map(
    (product, index) =>
      new Promise<Product>((resolve) => {
        setTimeout(async () => {
          const [reviews, specs] = await Promise.all([
            fetchReviews(product.asin).catch(() => []),
            fetchProductSpecs(product.asin).catch(() => ({})),
          ]);
          // Partial results on failure (PRD: "Error handling: partial results if some
          // products fail to fetch") — keep the product even if one or both fetches failed.
          done += 1;
          onProgress(done, total);
          resolve({ ...product, reviews, specs });
        }, index * REVIEW_FETCH_STAGGER_MS);
      }),
  );

  return Promise.all(tasks);
}

function filterProducts(products: Product[], intent: ExtractedIntent): Product[] {
  return products.filter((p) => {
    if (intent.brands.length > 0) {
      const titleLower = p.title.toLowerCase();
      if (!intent.brands.some((brand) => titleLower.includes(brand.toLowerCase()))) return false;
    }
    if (intent.priceMax > 0 && p.price > intent.priceMax) return false;
    if (intent.priceMin > 0 && p.price < intent.priceMin) return false;
    if (intent.minRating > 0 && p.rating < intent.minRating) return false;
    return true;
  });
}

function getLatestSearchSession(conversation: Conversation): SearchSession | null {
  for (let i = conversation.messages.length - 1; i >= 0; i -= 1) {
    const session = conversation.messages[i].searchSession;
    if (session) return session;
  }
  return null;
}

function buildSummaryText(intent: ExtractedIntent, products: Product[], bestBuyAsin: string, bestBuyReason: string): string {
  const visible = getDisplayProducts({ products, showSkipped: false });
  if (visible.length === 0) {
    return `I couldn't find any good matches for ${intent.category || "that"}. Try widening your budget or criteria.`;
  }
  const skippedCount = products.length - visible.length;
  const skipNote =
    skippedCount > 0
      ? ` (left out ${skippedCount} option${skippedCount === 1 ? "" : "s"} that didn't make the cut — just ask if you want to see them)`
      : "";
  const best = visible.find((p) => p.asin === bestBuyAsin);
  return `Found ${visible.length} option${visible.length === 1 ? "" : "s"} for "${intent.category}"${skipNote}. Best buy: ${
    best?.title ?? bestBuyAsin
  } — ${bestBuyReason}`;
}

function buildSkippedReveal(
  intent: ExtractedIntent,
  query: string,
  existingSession: SearchSession,
): Pick<Message, "content" | "searchSession"> {
  const filtered = filterProducts(existingSession.products, intent);
  const skipped = filtered.filter((p) => p.analysis?.verdict === "skip");

  const searchSession: SearchSession = {
    id: crypto.randomUUID(),
    query,
    extractedIntent: intent,
    searchUrl: existingSession.searchUrl,
    timestamp: new Date().toISOString(),
    products: skipped,
    showSkipped: true,
  };

  const content =
    skipped.length === 0
      ? "Nothing matched what I left out for this search — every option I found was at least decent."
      : `Here ${skipped.length === 1 ? "is" : "are"} the ${skipped.length} option${skipped.length === 1 ? "" : "s"} I left out, and why:`;

  return { content, searchSession };
}

async function runNewSearch(
  intent: ExtractedIntent,
  query: string,
  history: Message[],
): Promise<Pick<Message, "content" | "searchSession">> {
  broadcastProgress("Searching Amazon.in...");
  const searchUrl = buildSearchUrl(intent);
  const searchHtml = await fetchHtml(searchUrl);
  const parsed = await requestOffscreenParse({
    target: "offscreen",
    type: "parse_search_results",
    html: searchHtml,
    baseUrl: searchUrl,
  });
  const candidates = parsed.type === "parse_search_results" ? parsed.products : [];
  const top = candidates.slice(0, MAX_PRODUCTS);

  const withDetails = await fetchProductDetailsStaggered(top, (done, total) =>
    broadcastProgress(`Fetching reviews (${done}/${total})...`),
  );

  broadcastProgress("Analyzing reviews...");
  const comparison = await analyzeProducts(withDetails, intent, history);

  const searchSession: SearchSession = {
    id: crypto.randomUUID(),
    query,
    extractedIntent: intent,
    searchUrl,
    timestamp: new Date().toISOString(),
    products: comparison.rankedProducts,
    result: comparison,
  };

  return {
    content: buildSummaryText(intent, comparison.rankedProducts, comparison.bestBuyAsin, comparison.bestBuyReason),
    searchSession,
  };
}

async function runRefineFilter(
  intent: ExtractedIntent,
  query: string,
  history: Message[],
  existingSession: SearchSession,
): Promise<Pick<Message, "content" | "searchSession">> {
  broadcastProgress("Refining results...");
  const filtered = filterProducts(existingSession.products, intent);
  const comparison = await analyzeProducts(filtered, intent, history);

  const searchSession: SearchSession = {
    id: crypto.randomUUID(),
    query,
    extractedIntent: intent,
    searchUrl: existingSession.searchUrl,
    timestamp: new Date().toISOString(),
    products: comparison.rankedProducts,
    result: comparison,
  };

  return {
    content: buildSummaryText(intent, comparison.rankedProducts, comparison.bestBuyAsin, comparison.bestBuyReason),
    searchSession,
  };
}

async function handleUserMessage(text: string): Promise<Message> {
  const conversation: Conversation =
    (await getConversation()) ?? {
      id: crypto.randomUUID(),
      startedAt: new Date().toISOString(),
      platform: "amazon.in",
      messages: [],
    };

  const userMessage: Message = {
    id: crypto.randomUUID(),
    role: "user",
    content: text,
    timestamp: new Date().toISOString(),
  };
  conversation.messages.push(userMessage);
  await saveConversation(conversation);

  const history = conversation.messages.slice(0, -1);

  broadcastProgress("Thinking...");
  const { intentType, intent } = await extractIntent(text, history);

  let result: Pick<Message, "content" | "searchSession">;
  if (intent.showSkipped) {
    broadcastProgress("Pulling up what I left out...");
    const existingSession = getLatestSearchSession(conversation);
    result = existingSession
      ? buildSkippedReveal(intent, text, existingSession)
      : { content: "I haven't shown you any recommendations yet, so there's nothing left out to show." };
  } else if (intentType === "new_search") {
    result = await runNewSearch(intent, text, history);
  } else {
    const existingSession = getLatestSearchSession(conversation);
    if (!existingSession) {
      // Nothing to refine/answer from yet — fall back to a fresh search.
      result = await runNewSearch(intent, text, history);
    } else if (intentType === "refine_filter") {
      result = await runRefineFilter(intent, text, history, existingSession);
    } else {
      broadcastProgress("Answering...");
      const answer = await answerQuestion(text, history, existingSession.products);
      result = { content: answer };
    }
  }

  const assistantMessage: Message = {
    id: crypto.randomUUID(),
    role: "assistant",
    content: result.content,
    timestamp: new Date().toISOString(),
    searchSession: result.searchSession,
  };
  conversation.messages.push(assistantMessage);
  await saveConversation(conversation);

  return assistantMessage;
}

// Accepting the keepalive port is enough — Chrome won't put the service worker
// to sleep while a port connection is open, so the offscreen document stays
// alive and ready for the entire time the side panel is visible.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "keepalive") return;
  port.onDisconnect.addListener(() => {});
});

chrome.runtime.onMessage.addListener((message: UserMessageRequest, _sender, sendResponse) => {
  if (message.type !== "user_message") return;

  handleUserMessage(message.text)
    .then((assistantMessage) => {
      sendResponse({ type: "assistant_message", message: assistantMessage } satisfies UserMessageResponse);
    })
    .catch((err) => {
      sendResponse({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      } satisfies UserMessageResponse);
    });

  return true; // keep the message channel open for the async sendResponse above
});
