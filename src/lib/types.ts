export type Verdict = "best_buy" | "good" | "skip" | "wait";

export interface ExtractedIntent {
  category: string;
  priceMin: number;
  priceMax: number;
  brands: string[];
  specs: Record<string, string>;
  minRating: number;
  // True only when the user explicitly asks to see products that were left
  // out/skipped/not recommended — they're hidden by default (see lib/display.ts).
  showSkipped: boolean;
}

export interface Review {
  reviewId: string;
  rating: number;
  text: string;
  verifiedPurchase: boolean;
  helpfulVotes: number;
  date: string;
}

export interface ProductAnalysis {
  pros: string[];
  cons: string[];
  summary: string;
  verdict: Verdict;
  verdictReason: string;
  matchScore: number;
  rank: number;
}

export interface Product {
  asin: string;
  title: string;
  price: number;
  rating: number;
  reviewCount: number;
  imageUrl: string;
  productUrl: string;
  reviews: Review[];
  // The product's actual attributes from its detail page's spec tables
  // (capacity, cycle options, warranty terms, dimensions, etc.) — distinct
  // from ExtractedIntent.specs above, which is what the user asked for.
  specs?: Record<string, string>;
  analysis?: ProductAnalysis;
}

export interface ComparisonResult {
  sessionId: string;
  bestBuyAsin: string;
  bestBuyReason: string;
  rankedProducts: Product[];
  generatedAt: string;
}

export interface SearchSession {
  id: string;
  query: string;
  extractedIntent: ExtractedIntent;
  searchUrl: string;
  timestamp: string;
  products: Product[];
  // True only for a session explicitly built to reveal previously-hidden
  // skip-verdict products (see lib/display.ts) — normal sessions omit this.
  showSkipped?: boolean;
  result?: ComparisonResult;
}

export type MessageRole = "user" | "assistant";

export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: string;
  searchSession?: SearchSession;
}

export interface Conversation {
  id: string;
  startedAt: string;
  platform: "amazon.in";
  messages: Message[];
}
