import Anthropic from "@anthropic-ai/sdk";
import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import type { ComparisonResult, ExtractedIntent, Message, Product, Verdict } from "./types";
import { withAssociateTag } from "./amazon";
import { getApiKey, getAssociateTags } from "./storage";

// CLAUDE.md/PRD call this "claude-haiku-4-5" — using the dated model id the API requires.
const MODEL = "claude-haiku-4-5-20251001";

// Cap conversation history sent to Claude (PRD risk: "Context window overflow on long
// conversations" — mitigation: cap at last 6 messages).
const MAX_HISTORY_MESSAGES = 6;

async function getClient(): Promise<Anthropic> {
  const apiKey = await getApiKey();
  if (!apiKey) {
    throw new Error("No Anthropic API key set. Add one in the extension's options page.");
  }
  // No backend by design (PRD) — the user's own key is used directly from the browser.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
}

function toClaudeHistory(history: Message[]): Anthropic.MessageParam[] {
  return history.slice(-MAX_HISTORY_MESSAGES).map((m) => ({
    role: m.role,
    content: m.content,
  }));
}

export type IntentType = "new_search" | "refine_filter" | "question";

export interface IntentResult {
  intentType: IntentType;
  intent: ExtractedIntent;
}

const EXTRACT_INTENT_TOOL: Tool = {
  name: "extract_intent",
  description:
    "Classify the user's shopping query and extract structured search criteria for Amazon.in home appliance search.",
  input_schema: {
    type: "object",
    properties: {
      intentType: {
        type: "string",
        enum: ["new_search", "refine_filter", "question"],
        description:
          "new_search: user wants to search for a new product category. refine_filter: user wants to filter/narrow products already shown (brand, price, rating). question: user is asking a question about already-shown products (no new filtering or search needed).",
      },
      category: {
        type: "string",
        description:
          "Product category, preserving the user's specific sub-type/wording exactly — do not generalize " +
          "it away. E.g. if the user says 'convection microwave oven', use 'convection microwave oven', " +
          "not just 'microwave oven' (that would also match solo/grill microwaves, which is wrong). " +
          "Similarly keep distinctions like 'front-load washing machine' vs 'washing machine'.",
      },
      priceMin: { type: "number", description: "Minimum price in INR, 0 if unspecified" },
      priceMax: { type: "number", description: "Maximum price in INR, 0 if unspecified" },
      brands: { type: "array", items: { type: "string" }, description: "Brand names mentioned" },
      specs: {
        type: "object",
        description: "Other specs mentioned, e.g. { capacity: '7kg', type: 'front-load' }",
        additionalProperties: { type: "string" },
      },
      minRating: { type: "number", description: "Minimum star rating mentioned, 0 if unspecified" },
      showSkipped: {
        type: "boolean",
        description:
          "True ONLY if the user explicitly asks to see products that were left out, skipped, excluded, " +
          "or not recommended (e.g. 'what did you skip', 'show me the rest', 'show options you didn't " +
          "recommend'). False for everything else, including normal new searches and refinements.",
      },
    },
    required: ["intentType", "category", "priceMin", "priceMax", "brands", "specs", "minRating", "showSkipped"],
  },
};

export async function extractIntent(query: string, history: Message[]): Promise<IntentResult> {
  const client = await getClient();
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system:
      "You are the intent-extraction step of a shopping assistant for Amazon.in home appliances. " +
      "Use conversation history to decide if this is a brand new search, a refinement of products " +
      "already shown, or a question about already-shown products. Separately flag showSkipped if " +
      "the user is asking to see products that were left out/not recommended. Always call extract_intent.",
    messages: [...toClaudeHistory(history), { role: "user", content: query }],
    tools: [EXTRACT_INTENT_TOOL],
    tool_choice: { type: "tool", name: "extract_intent" },
  });

  const toolUse = response.content.find((block) => block.type === "tool_use");
  if (!toolUse || toolUse.type !== "tool_use") {
    throw new Error("Claude did not return a structured intent.");
  }

  const input = toolUse.input as Record<string, unknown>;
  return {
    intentType: input.intentType as IntentType,
    intent: {
      category: (input.category as string) ?? "",
      priceMin: (input.priceMin as number) ?? 0,
      priceMax: (input.priceMax as number) ?? 0,
      brands: (input.brands as string[]) ?? [],
      specs: (input.specs as Record<string, string>) ?? {},
      minRating: (input.minRating as number) ?? 0,
      showSkipped: Boolean(input.showSkipped),
    },
  };
}

const RANK_PRODUCTS_TOOL: Tool = {
  name: "rank_products",
  description: "Rank and analyze products based on their reviews and the user's stated criteria.",
  input_schema: {
    type: "object",
    properties: {
      bestBuyAsin: { type: "string" },
      bestBuyReason: { type: "string" },
      rankedProducts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            asin: { type: "string" },
            pros: { type: "array", items: { type: "string" } },
            cons: { type: "array", items: { type: "string" } },
            summary: { type: "string" },
            verdict: { type: "string", enum: ["best_buy", "good", "skip", "wait"] },
            verdictReason: { type: "string" },
            matchScore: { type: "number", description: "0-100, how well it matches stated criteria" },
            rank: { type: "number" },
          },
          required: ["asin", "pros", "cons", "summary", "verdict", "verdictReason", "matchScore", "rank"],
        },
      },
    },
    required: ["bestBuyAsin", "bestBuyReason", "rankedProducts"],
  },
};

function productsToPrompt(products: Product[]): string {
  return products
    .map((p) => {
      const specLines = Object.entries(p.specs ?? {})
        .map(([key, value]) => `  - ${key}: ${value}`)
        .join("\n");
      const reviewLines = p.reviews
        .map((r) => `  - [${r.rating}/5${r.verifiedPurchase ? ", verified" : ""}] ${r.text}`)
        .join("\n");
      return (
        `ASIN: ${p.asin}\nTitle: ${p.title}\nPrice: ₹${p.price}\nRating: ${p.rating} (${p.reviewCount} reviews)\n` +
        `Specs (seller-provided factual attributes, including warranty terms — not reviewer opinion):\n` +
        `${specLines || "  (no specs fetched)"}\n` +
        `Reviews:\n${reviewLines || "  (no reviews fetched)"}`
      );
    })
    .join("\n\n");
}

export async function analyzeProducts(
  products: Product[],
  intent: ExtractedIntent,
  history: Message[],
): Promise<ComparisonResult> {
  const client = await getClient();
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 4096,
    system:
      "You are a shopping assistant for Amazon.in home appliances. Rank the given products strictly " +
      "using the review text and specs provided — never invent claims not supported by them. " +
      "Each product has two kinds of evidence: Specs (factual seller-provided attributes, including " +
      "warranty terms — trust these for objective questions like capacity, cycle options, or warranty " +
      "duration) and Reviews (real customer experience — use these for subjective questions like " +
      "reliability or ease of use). When the user's stated criteria mention a specific feature, capacity, " +
      "or warranty requirement, check the Specs block first — don't guess from the title alone. " +
      "Amazon's own search is fuzzy/relevance-based, so the candidate list may include products from an " +
      "adjacent but distinct category or sub-type (e.g. a solo/grill microwave when the user asked for " +
      "convection, or a top-load washing machine when they asked for front-load) — check each product's " +
      "title and specs against the user's stated category/specs before analyzing reviews. If a product " +
      "clearly doesn't match the requested category, sub-type, or a hard spec requirement, verdict it " +
      "'skip' regardless of how good its reviews are, and say what it actually is in verdictReason. " +
      "Always call rank_products.",
    messages: [
      ...toClaudeHistory(history),
      {
        role: "user",
        content:
          `User's criteria: ${JSON.stringify(intent)}\n\nProducts:\n\n${productsToPrompt(products)}`,
      },
    ],
    tools: [RANK_PRODUCTS_TOOL],
    tool_choice: { type: "tool", name: "rank_products" },
  });

  const toolUse = response.content.find((block) => block.type === "tool_use");
  if (!toolUse || toolUse.type !== "tool_use") {
    throw new Error("Claude did not return a structured ranking.");
  }

  const input = toolUse.input as {
    bestBuyAsin: string;
    bestBuyReason: string;
    rankedProducts: Array<{
      asin: string;
      pros: string[];
      cons: string[];
      summary: string;
      verdict: Verdict;
      verdictReason: string;
      matchScore: number;
      rank: number;
    }>;
  };

  const associateTags = await getAssociateTags();
  const byAsin = new Map(products.map((p) => [p.asin, p]));
  const rankedProducts: Product[] = input.rankedProducts
    .map((analysis): Product | null => {
      const product = byAsin.get(analysis.asin);
      if (!product) return null;
      return {
        ...product,
        productUrl: withAssociateTag(product.productUrl, associateTags[analysis.verdict]),
        analysis: {
          pros: analysis.pros,
          cons: analysis.cons,
          summary: analysis.summary,
          verdict: analysis.verdict,
          verdictReason: analysis.verdictReason,
          matchScore: analysis.matchScore,
          rank: analysis.rank,
        },
      };
    })
    .filter((p): p is Product => p !== null)
    .sort((a, b) => (a.analysis?.rank ?? 0) - (b.analysis?.rank ?? 0));

  return {
    sessionId: crypto.randomUUID(),
    bestBuyAsin: input.bestBuyAsin,
    bestBuyReason: input.bestBuyReason,
    rankedProducts,
    generatedAt: new Date().toISOString(),
  };
}

export async function answerQuestion(
  query: string,
  history: Message[],
  products: Product[],
): Promise<string> {
  const client = await getClient();
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system:
      "You are a shopping assistant for Amazon.in home appliances. Answer the user's question using " +
      "only the product and review data already shown below — never invent claims not supported by it. " +
      "If the data doesn't cover the question, say so plainly.",
    messages: [
      ...toClaudeHistory(history),
      {
        role: "user",
        content: `Products already shown:\n\n${productsToPrompt(products)}\n\nQuestion: ${query}`,
      },
    ],
  });

  const textBlock = response.content.find((block) => block.type === "text");
  return textBlock && textBlock.type === "text" ? textBlock.text : "";
}
