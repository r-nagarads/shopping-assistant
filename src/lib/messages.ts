import type { Message, Product, Review } from "./types";

// Sidepanel -> background. One-shot request/response (not a long-lived port —
// MV3 service workers go dormant after ~30s idle and kill any open port,
// which throws "Attempting to use a disconnected port object" on the next
// send. A fresh sendMessage call always wakes the service worker.
export type UserMessageRequest = { type: "user_message"; text: string };

export type UserMessageResponse =
  | { type: "assistant_message"; message: Message }
  | { type: "error"; text: string };

// Background -> sidepanel, broadcast via chrome.runtime.sendMessage while a
// user_message request is being processed (no response expected).
export type ProgressBroadcast = { type: "progress"; text: string };

// Background -> offscreen document, via chrome.runtime.sendMessage.
export type OffscreenRequest =
  | { target: "offscreen"; type: "parse_search_results"; html: string; baseUrl: string }
  | { target: "offscreen"; type: "parse_reviews"; html: string; maxReviews: number }
  | { target: "offscreen"; type: "parse_product_specs"; html: string };

export type OffscreenResponse =
  | { type: "parse_search_results"; products: Product[] }
  | { type: "parse_reviews"; reviews: Review[] }
  | { type: "parse_product_specs"; specs: Record<string, string> };
