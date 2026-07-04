import { parseSearchResults, parseReviews, parseProductSpecs } from "../lib/parse";
import type { OffscreenRequest, OffscreenResponse } from "../lib/messages";

chrome.runtime.onMessage.addListener((message: OffscreenRequest, _sender, sendResponse) => {
  if (message.target !== "offscreen") return;

  if (message.type === "parse_search_results") {
    const products = parseSearchResults(message.html, message.baseUrl);
    sendResponse({ type: "parse_search_results", products } satisfies OffscreenResponse);
    return;
  }

  if (message.type === "parse_reviews") {
    const reviews = parseReviews(message.html, message.maxReviews);
    sendResponse({ type: "parse_reviews", reviews } satisfies OffscreenResponse);
    return;
  }

  if (message.type === "parse_product_specs") {
    const specs = parseProductSpecs(message.html);
    sendResponse({ type: "parse_product_specs", specs } satisfies OffscreenResponse);
    return;
  }
});
