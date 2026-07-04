# PRD — Shopping Assistant Chrome Extension
**Capstone Cohort 6 | Owner: Rohan | Tier 2 (Medium complexity)**

---

## Problem

Indian shoppers on Amazon.in searching for home appliances (washing machines, refrigerators, ACs, etc.) face two problems:

1. **Discovery is manual** — they have to know exactly what to search for. Filters exist but require navigating Amazon's UI.
2. **Comparison is overwhelming** — dozens of products with hundreds of reviews per product. Nobody reads them all. Decisions are made on incomplete information.

Existing tools (Amazon Rufus, WhichOne.ai) are either platform-locked or work only on single product pages — none let you have a natural conversation to discover and compare products in one flow.

**One sentence:** Indian shoppers have no conversational tool that understands what they need, searches Amazon.in for them, reads the reviews, and tells them exactly what to buy.

---

## Solution

A Chrome extension with a chat interface that lets Indian shoppers describe what they're looking for in plain English. The extension searches Amazon.in, autonomously fetches reviews from the top 10 matching products, and returns a ranked recommendation — all within the conversation, in under 12 seconds.

---

## Target User

Indian online shoppers actively considering a home appliance purchase on Amazon.in. They know roughly what they want (category, budget, maybe a brand preference) but are overwhelmed by the number of options and don't want to read 200 reviews to make a decision.

**Example persona:** Priya, 32, Bangalore. Looking for a washing machine under ₹30,000. Has 3 tabs open on Amazon.in, read 10 reviews, still unsure. Would rather just ask someone she trusts.

---

## Competitive Landscape

### Browser Extensions
| Tool | Market | Gap |
|------|--------|-----|
| Honey / Capital One Shopping | US | Price/coupons only. No review analysis, no chat. |
| WhichOne.ai | US | Single product page only. No conversational flow. |
| Compara AI | US | Single product page, review summaries. No search or chat. |
| Fakespot | US | Fake review detection only. Not available in India. |
| BuyScout | Not confirmed for India/Amazon.in — appears multi-retailer/global | Page-injected copilot, single product page only (no category-level search/discovery). Cross-store price comparison is for the *same* item across retailers, not ranking *different* competing products against stated criteria. No conversational/multi-turn interface. |

### Platform-Native AI
| Tool | Market | Gap |
|------|--------|-----|
| Amazon Rufus | US + India | Locked inside Amazon app/site. No browser extension. Limited to Amazon catalogue. |
| Flipkart Flippi | India | Locked inside Flipkart app only. No browser extension. |
| Google Shopping AI | US + India | Surface-level comparison. No deep review synthesis. Not conversational. |
| Perplexity Shopping | US | Requires leaving your shopping tab. Not contextual or India-focused. |
| Microsoft Edge Copilot | US | Manual trigger only. No India focus, no proactive comparison. |

**Gap:** No browser extension offers a conversational, multi-turn interface that searches Amazon.in, fetches and synthesises reviews across multiple products, and gives a ranked recommendation tailored to the user's stated criteria.

---

## Key User Flows

### Flow 1 — Conversational Discovery (Primary)
1. User opens extension side panel from any page
2. Types: *"I need a front-load washing machine under ₹30,000, at least 7kg, good energy rating"*
3. Extension extracts: category=washing machine, type=front-load, price_max=₹30,000, capacity=7kg
4. Constructs Amazon.in search URL with filters → fetches top 10 results
5. Fetches reviews for each product in parallel
6. Claude ranks by stated criteria + synthesises → responds with ranked product cards + best buy verdict
7. User follows up: *"Show me only LG or Samsung"* → Claude re-filters, responds
8. User follows up: *"What do reviewers say about the noise level of the top pick?"* → Claude answers from review data

### Flow 2 — Refinement & Follow-up (Multi-turn)
After the initial response, the user can:
- Filter by brand: *"Only show me Bosch or IFB"*
- Change budget: *"What's the best option under ₹20,000?"*
- Ask specific questions: *"Which one has the best after-sales service?"*
- Compare two: *"Compare the top 2 picks"*

The conversation context is retained within the session so Claude understands what products were already surfaced.

---

## Features — MVP Scope

### Must have
- [ ] Chrome side panel with chat interface (multi-turn conversation)
- [ ] Natural language intent extraction (category, price, specs, brand, rating)
- [ ] Construct and fetch Amazon.in search URL based on extracted intent
- [ ] Scrape top 10 products (ASIN, title, price, rating, review count) from search results
- [ ] Fetch verified English reviews from each product's review page in parallel
- [ ] Send conversation history + product data to Claude → structured response with ranked cards
- [ ] Inline product cards in chat: image, title, price, rating, pros/cons, verdict badge
- [ ] Loading state: *"Searching Amazon.in... Fetching reviews (3/10)..."*
- [ ] Follow-up understanding: re-filter or answer questions from existing context
- [ ] Error handling: partial results if some products fail to fetch
- [ ] API key entry via options page (stored in `chrome.storage.local`)
- [ ] Conversation + results cached per session (`chrome.storage.session`)

### Nice to have (post-MVP)
- [x] **"New Search" button** in the side panel header — clears `chrome.storage.session` and resets React state; shown only when there are messages; disabled while a request is in progress
- [ ] User preferences — saved brands, budget ranges (stored in `chrome.storage.local`)
- [ ] Comparison tab — side-by-side product view
- [ ] Thumbs up/down feedback per recommendation
- [ ] Activate on Amazon.in product detail pages (content script)
- [ ] Expand to all categories (not just home appliances)
- [ ] Add Flipkart — cross-platform comparison
- [ ] Price vs. quality weighting slider
- [ ] Organic-first candidate selection — deprioritize sponsored search slots when selecting the top 10 products to review-fetch (currently just `slice(0, 10)` on document order)

### Out of scope for MVP
- [ ] Backend server or database
- [ ] User accounts / history across sessions
- [ ] RAG / vector store
- [ ] Hindi or Hinglish review support
- [ ] Price tracking over time
- [ ] Mobile
- [ ] US market (Amazon.com / Walmart)

---

## Data Model

```
Conversation
├─ id
├─ startedAt
├─ platform              ("amazon.in")
└─ messages: Message[]

Message
├─ id
├─ role                  ("user" | "assistant")
├─ content               (text or structured response)
├─ timestamp
└─ searchSession?        (linked if this message triggered a search)

SearchSession
├─ id
├─ query                 (raw user query)
├─ extractedIntent       { category, priceMax, brand[], specs{}, minRating, showSkipped }
├─ searchUrl             (constructed Amazon.in URL)
├─ timestamp
├─ products: Product[]   (full analyzed set — see display rule below)
└─ showSkipped?          (true only for a session built to reveal left-out products)

Product
├─ asin
├─ title
├─ price                 (in INR)
├─ rating
├─ reviewCount
├─ imageUrl
├─ productUrl
├─ reviews: Review[]
├─ specs?: Record<string,string>  (from product detail page's spec tables — capacity,
│                                   cycle options, warranty terms, dimensions, etc.)
└─ analysis: ProductAnalysis

Review
├─ reviewId
├─ rating
├─ text
├─ verifiedPurchase
├─ helpfulVotes
└─ date

ProductAnalysis
├─ pros: string[]
├─ cons: string[]
├─ summary
├─ verdict               ("best_buy" | "good" | "skip" | "wait")
├─ verdictReason
├─ matchScore            (how well it matches stated criteria, 0-100)
└─ rank

ComparisonResult
├─ sessionId
├─ bestBuyAsin
├─ bestBuyReason
├─ rankedProducts: ProductAnalysis[]
└─ generatedAt
```

**Display rule:** at most 6 product cards shown per turn. `skip`-verdict products are hidden by default (full analyzed set stays in `SearchSession.products` either way) — surfaced only when the user explicitly asks to see what was left out (e.g. "what did you skip"), which builds a new `SearchSession` with `showSkipped: true` containing just those products, no re-fetch or re-analysis needed.

**Verdict labels (consumer-facing):** the raw `Verdict` enum (`best_buy`/`good`/`skip`/`wait`) drives internal logic (sorting, Associates tag selection) but is never shown as-is — the UI renders softer labels: Best Buy / Good Option / Not Recommended / Limited Data.

---

## Success Metrics

**North star:** purchase conversion attributed to the assistant's recommendations. Not directly observable (no backend, no Amazon order-lookup API exists for third-party apps), so it's measured via Amazon Associates tracking tags on product links, broken down per verdict.

| Metric | Target | How to measure |
|--------|--------|----------------|
| **Conversion rate (Amazon Associates)** | best_buy verdict converts at a higher rate than good/skip/wait | Per-verdict Associates tracking tags (`tag=shopassist-<verdict>-21`) on every product link, read from Associates Central. Requires enrolling in the amazon.in Associates program — until enrolled, links carry placeholder tag values and won't attribute. |
| Click-through rate (leading indicator) | ≥40% of search sessions have ≥1 product click | Client-side click logging, grouped by `SearchSession.id` (excludes zero-result searches and question-intent turns, which have no product cards) — not yet instrumented |
| Recommendation accuracy | ≥80% thumbs up | In-chat feedback button — not yet built (post-MVP) |
| Review summary completeness | ≥90% key themes captured | Manual spot-check of 20 searches |
| Hallucination rate | <3% | Manual audit — claims not in review data |
| End-to-end latency | <12 seconds | Query submitted → ranked cards rendered |
| Follow-up understanding | ≥85% correctly re-filtered | Test 20 multi-turn conversations |
| Page coverage | Works on 20 home appliance search queries on Amazon.in | Manual QA pass |

---

## Storage Design (MVP — No Backend)

All data is stored client-side in Chrome's built-in storage APIs. No server, no database, no auth.

### `chrome.storage.local` — Persists across sessions
```
{
  anthropicApiKey: string         // User's Claude API key (entered in options page)
}
```

### `chrome.storage.session` — Cleared when browser closes
```
{
  conversation: {
    id: string,
    startedAt: string,
    platform: "amazon.in",
    messages: [
      {
        id: string,
        role: "user" | "assistant",
        content: string,
        timestamp: string,
        searchSession?: {           // Only present on assistant messages that triggered a search
          id: string,
          query: string,
          extractedIntent: {
            category: string,
            priceMax: number,       // in INR
            priceMin: number,       // in INR
            brands: string[],
            specs: {},              // e.g. { capacity: "7kg", type: "front-load" }
            minRating: number
          },
          searchUrl: string,
          products: [
            {
              asin: string,
              title: string,
              price: number,        // in INR
              rating: number,
              reviewCount: number,
              imageUrl: string,
              productUrl: string,
              analysis: {
                pros: string[],
                cons: string[],
                summary: string,
                verdict: "best_buy" | "good" | "skip" | "wait",
                verdictReason: string,
                matchScore: number, // 0-100, how well it matches stated criteria
                rank: number
              }
            }
          ],
          bestBuyAsin: string,
          bestBuyReason: string
        }
      }
    ]
  }
}
```

### Storage limits
| Storage | Limit | Our usage |
|---------|-------|-----------|
| `chrome.storage.local` | 10 MB | ~1 KB (API key only) |
| `chrome.storage.session` | 10 MB | ~200–400 KB per conversation (8 reviews × 10 products × ~500 chars each) |

Well within limits. No compression or pruning needed for MVP.

### Post-MVP addition (v1.1)
`chrome.storage.local` will also store:
```
{
  userPreferences: {
    savedBrands: string[],        // e.g. ["Samsung", "LG", "Bosch"]
    defaultBudgetMax: number,     // in INR
    defaultBudgetMin: number,
    preferredCategories: string[]
  }
}
```

---

## Tech Stack

| Layer | Choice | Reason |
|-------|--------|--------|
| Extension framework | Manifest V3 | Current Chrome standard |
| UI | React + Vite + TypeScript | Component model suits chat + cards |
| Styling | Tailwind CSS | Fast to iterate |
| AI | Claude API (`claude-haiku-4-5`) | Fast, cheap, handles multi-turn context |
| Storage | `chrome.storage.session` | Auto-clears on browser close, no backend needed |

---

## Risks

| Risk | Likelihood | Mitigation / Status |
|------|-----------|------------|
| Amazon.in blocks parallel review fetches | Medium | 200ms stagger between requests; requests carry user's session cookies. No blocking observed in Phase 4 testing. |
| Amazon.in changes review page DOM | High (over time) | Target stable `data-hook` attributes; add fallback selectors. One DOM breakage already caught and fixed in Phase 4 (review count selector). |
| Claude misinterprets follow-up query | Medium | Pass full conversation history on every turn; test 20 multi-turn scenarios in Phase 4. |
| Latency >12s due to 10 parallel fetches + Claude | Medium | Use Haiku; cap at 8 reviews per product; show streaming progress. Third per-product fetch added (specs from `/dp/{asin}`) — runs concurrently with review fetch to bound cost. Not yet timed under load. |
| Context window overflow on long conversations | Low | Cap conversation history at last 6 messages; summarise older turns if needed. |
| Amazon.in search URL filter construction fails | Low (mitigated) | Price filter (`refinements=p_36`) confirmed against a real Amazon.in URL. Rating filter (`RATING_NODE_IDS`) still unverified — Claude applies `minRating` post-fetch as a fallback. |
| Sponsored products crowd out organic results | Medium | Sponsored cards included in the top-10 candidate pool; ranked purely on review/spec merit. Title extraction fallback (image `alt`) handles "Sponsored" label bug. Organic-first prioritization not yet implemented (post-MVP). |

---

## Product Roadmap

| Version | Scope |
|---------|-------|
| **MVP** | Amazon.in · Home appliances · English · Multi-turn chat |
| **v1.1** | Amazon.in · All product categories |
| **v1.2** | Comparison tab (side-by-side product view) |
| **v1.3** | Flipkart support — first cross-platform tool in India |
| **v2.0** | Amazon.com + Walmart — US market expansion |
| **v3.0** | Personalisation — price vs. quality weighting per user |
