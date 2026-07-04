import type { ExtractedIntent } from "./types";

const BASE_URL = "https://www.amazon.in";

// Amazon's "4 stars & up" / "3 stars & up" rating filter uses internal rh=p_72:<nodeId>
// values that are opaque, locale-specific, and not documented anywhere stable.
// Best-effort mapping for common cases; unmapped values fall back to keyword-only
// filtering (Claude is told the minRating so it can still apply it when ranking).
// PRD risk: "Amazon.in search URL filter construction fails" — validate against
// live Amazon.in search pages and adjust/extend this map during Phase 4.
const RATING_NODE_IDS: Record<number, string> = {
  4: "p_72:1318476031",
  3: "p_72:1318475031",
};

// Confirmed against a real Amazon.in-generated URL (price-slider filter applied
// in the live UI): refinements=p_36:<minPaise>-<maxPaise>, where an empty side
// means unbounded. Unlike RATING_NODE_IDS above, this is verified, not guessed.
function buildPriceRefinement(intent: ExtractedIntent): string | null {
  if (intent.priceMin <= 0 && intent.priceMax <= 0) return null;
  const minPaise = intent.priceMin > 0 ? String(intent.priceMin * 100) : "";
  const maxPaise = intent.priceMax > 0 ? String(intent.priceMax * 100) : "";
  return `p_36:${minPaise}-${maxPaise}`;
}

export function buildSearchUrl(intent: ExtractedIntent): string {
  const keywordParts = [intent.category, ...intent.brands, ...Object.values(intent.specs)].filter(
    Boolean,
  );
  const params = new URLSearchParams();
  params.set("k", keywordParts.join(" "));

  const priceRefinement = buildPriceRefinement(intent);
  if (priceRefinement) params.set("refinements", priceRefinement);

  const ratingNode = RATING_NODE_IDS[Math.floor(intent.minRating)];
  if (ratingNode) params.set("rh", ratingNode);

  return `${BASE_URL}/s?${params.toString()}`;
}

export function buildReviewUrl(asin: string): string {
  return `${BASE_URL}/product-reviews/${asin}?sortBy=helpful&reviewerType=verified_purchase_review`;
}

export function buildProductDetailUrl(asin: string): string {
  return `${BASE_URL}/dp/${asin}`;
}

// Appends/replaces the Amazon Associates tracking tag on a product URL so
// click-throughs attribute to this extension in Associates Central.
export function withAssociateTag(productUrl: string, tag: string): string {
  if (!productUrl) return productUrl;
  try {
    const url = new URL(productUrl);
    url.searchParams.set("tag", tag);
    return url.toString();
  } catch {
    return productUrl;
  }
}
