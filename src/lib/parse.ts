import type { Product, Review } from "./types";

// Best-effort selectors against Amazon.in's current DOM. Amazon changes markup
// over time (PRD risk: "Amazon.in changes review page DOM" — High likelihood),
// so each extractor tries a primary `data-*` attribute selector first, then a
// class-based fallback. Validate against live Amazon.in pages during Phase 4
// and extend the fallbacks here as breakage is found.

function text(el: Element | null): string {
  return el?.textContent?.trim() ?? "";
}

function firstMatch(root: ParentNode, selectors: string[]): Element | null {
  for (const selector of selectors) {
    const el = root.querySelector(selector);
    if (el) return el;
  }
  return null;
}

function parsePrice(raw: string): number {
  const digits = raw.replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
}

function parseRating(raw: string): number {
  const match = raw.match(/[\d.]+/);
  return match ? Number(match[0]) : 0;
}

function parseCount(raw: string): number {
  const cleaned = raw.replace(/[(),+]/g, "");
  if (/\bone\b/i.test(cleaned)) return 1;

  // Amazon abbreviates large counts, e.g. "2.3K" (2,300) or "1.2M" (1,200,000),
  // alongside plain comma-grouped numbers like "1,234" — handle both.
  const match = cleaned.match(/(\d[\d,.]*)\s*(K|M)?/i);
  if (!match) return 0;

  const num = Number(match[1].replace(/,/g, ""));
  if (Number.isNaN(num)) return 0;

  const suffix = match[2]?.toUpperCase();
  if (suffix === "K") return Math.round(num * 1_000);
  if (suffix === "M") return Math.round(num * 1_000_000);
  return Math.round(num);
}

export function parseSearchResults(html: string, baseUrl: string): Product[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const cards = doc.querySelectorAll('div[data-component-type="s-search-result"][data-asin]');

  const products: Product[] = [];
  cards.forEach((card) => {
    const asin = card.getAttribute("data-asin");
    if (!asin) return;

    const titleEl = firstMatch(card, [
      'h2 a span',
      '[data-cy="title-recipe"] a span',
      "h2 span",
    ]);
    const linkEl = firstMatch(card, ["h2 a", 'a[href*="/dp/"]']) as HTMLAnchorElement | null;
    const priceEl = firstMatch(card, ["span.a-price > span.a-offscreen", "span.a-price-whole"]);
    const ratingEl = firstMatch(card, ["i.a-icon-star-small span.a-icon-alt", "span.a-icon-alt"]);
    const reviewCountEl = firstMatch(card, [
      'a[href*="customerReviews"] span.s-underline-text',
      "span.s-underline-text",
      "span.a-size-base.s-underline-text",
    ]);
    const imageEl = card.querySelector("img.s-image") as HTMLImageElement | null;

    // On sponsored cards, our title selectors apparently land on a "Sponsored"
    // label instead of the real title. Rather than exclude an otherwise-good
    // product just for being sponsored, fall back to the product image's alt
    // text — a near-universal accessibility/SEO convention (alt = product
    // name) that isn't tied to Amazon's sponsored-vs-organic markup at all.
    // TODO: still pending real markup to fix the primary selector properly.
    let title = text(titleEl);
    if (!title || /^sponsored$/i.test(title)) {
      title = imageEl?.getAttribute("alt")?.trim() ?? "";
    }
    if (!title || /^sponsored$/i.test(title)) return;

    products.push({
      asin,
      title,
      price: parsePrice(text(priceEl)),
      rating: parseRating(text(ratingEl)),
      reviewCount: parseCount(text(reviewCountEl)),
      imageUrl: imageEl?.getAttribute("src") ?? "",
      productUrl: linkEl ? new URL(linkEl.getAttribute("href") ?? "", baseUrl).toString() : "",
      reviews: [],
    });
  });

  return products;
}

// Keys that duplicate fields we already have cleanly from elsewhere (search
// card rating/reviewCount, or the asin itself) — excluded to avoid noisy
// duplication in the prompt sent to Claude.
const SPEC_KEYS_TO_SKIP = new Set(["Customer Reviews", "ASIN"]);

export function parseProductSpecs(html: string): Record<string, string> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  // Confirmed: a product page has multiple of these tables (Features & Specs,
  // Measurements, Item details, Materials & Care, etc.) — collect all of them,
  // not just the first. Warranty info (key "Warranty Description") lives in
  // here too, no separate selector needed.
  const tables = doc.querySelectorAll("table.a-keyvalue.prodDetTable");

  const specs: Record<string, string> = {};
  tables.forEach((table) => {
    table.querySelectorAll("tr").forEach((row) => {
      const key = text(row.querySelector("th.prodDetSectionEntry"));
      const value = text(row.querySelector("td"));
      if (!key || !value || SPEC_KEYS_TO_SKIP.has(key)) return;
      specs[key] = value;
    });
  });

  return specs;
}

export function parseReviews(html: string, maxReviews = 8): Review[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const containers = doc.querySelectorAll('div[data-hook="review"]');

  const reviews: Review[] = [];
  containers.forEach((container, index) => {
    if (reviews.length >= maxReviews) return;

    const reviewId = container.id || `review-${index}`;
    const ratingEl = firstMatch(container, [
      '[data-hook="review-star-rating"] span.a-icon-alt',
      '[data-hook="cmps-review-star-rating"] span.a-icon-alt',
    ]);
    const bodyEl = firstMatch(container, ['[data-hook="review-body"] span', '[data-hook="review-body"]']);
    const dateEl = firstMatch(container, ['[data-hook="review-date"]']);
    const helpfulEl = firstMatch(container, ['[data-hook="helpful-vote-statement"]']);
    const verified = Boolean(firstMatch(container, ['[data-hook="avp-badge"]']));

    const text_ = text(bodyEl);
    if (!text_) return;

    reviews.push({
      reviewId,
      rating: parseRating(text(ratingEl)),
      text: text_,
      verifiedPurchase: verified,
      helpfulVotes: parseCount(text(helpfulEl)),
      date: text(dateEl),
    });
  });

  return reviews;
}
