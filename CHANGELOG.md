# Changelog

All notable changes to the Shopping Assistant Chrome Extension are documented here.
Format: `## [Phase / Version] — YYYY-MM-DD`

---

## [Phase 1 — Scope & Research] — 2026-06-07

### Decided
- Project: Shopping Assistant Chrome Extension (Capstone Cohort 6, Tier 2)
- Primary target: Amazon search results pages
- Core differentiator: autonomously fetches top 10 product review pages and synthesises a cross-product comparison — no competitor does this from a search page

### Research findings
- Studied 5 competitors: Honey, Capital One Shopping, WhichOne.ai, Compara AI, Fakespot
- All existing tools operate on single product pages or offer price/coupon features only
- No extension currently does multi-page autonomous fetch + LLM synthesis from a search page
- Amazon Rufus is the closest but is locked inside Amazon.com

---

## [Phase 2 — Design] — 2026-06-18

### Decided
- UI: Chrome side panel (not popup) for space to show ranked product cards
- Primary flow: search page → compare top 10 → ranked results with best buy badge
- Secondary flow: product detail page → single product summary + mini-comparison
- Data model: SearchSession → Product[] → Review[] + ProductAnalysis, ComparisonResult
- Storage: `chrome.storage.session` (no backend, auto-clears on browser close)
- API key: entered by user in options page, stored in `chrome.storage.local`
- Fetching: parallel with 200ms stagger, review endpoint per ASIN
- LLM: `claude-haiku-4-5`, cap at 8 reviews per product per call

### Created
- `CLAUDE.md` — project context for Claude Code sessions
- `PRD.md` — full product requirements document
- `CHANGELOG.md` — this file

---

## [Scoping Update] — 2026-06-20

### Decided
- **Market pivot:** India-first (was US-first)
- **MVP platform:** Amazon.in only (Flipkart is v1.3)
- **MVP category:** Home appliances only (all categories in v1.1)
- **MVP language:** English reviews only
- **Interface:** Conversational chat as primary interface (multi-turn)
- **No separate comparison tab for MVP** — comparison surfaced inline in chat as product cards
- **Competitive analysis completed:** No browser extension globally does conversational multi-turn product discovery + cross-product review synthesis from a search page. Top-right quadrant of the opportunity map is empty.

### Updated
- `CLAUDE.md` — market, platform, interface, roadmap
- `PRD.md` — problem statement, target user, flows, data model, roadmap, risks

---

<!-- Add new entries below as you complete Phase 3 and Phase 4 -->

## [Storage Decision] — 2026-06-20

### Decided
- **No backend database for MVP** — all storage via Chrome's built-in APIs
- `chrome.storage.local` — API key only (persists across sessions)
- `chrome.storage.session` — full conversation + search results + product analysis (clears on browser close)
- **User preferences (saved brands, budgets)** deferred to v1.1 — will use `chrome.storage.local`
- Storage well within Chrome's 10MB limits (~200–400 KB per conversation)

---

## [Phase 3 — Build & AI Integration] — 2026-06-20

### Built
- `src/lib/`: `storage.ts` (chrome.storage helpers), `amazon.ts` (search/review URL builders), `parse.ts` (DOMParser-based HTML scraping for search results + reviews), `claude.ts` (all Claude calls — intent extraction, product ranking, follow-up Q&A), `messages.ts` (sidepanel↔background↔offscreen message types)
- `src/background/service-worker.ts` — orchestrates the full search flow (extract intent → fetch search results → fetch reviews in parallel with 200ms stagger → analyze/rank → stream progress to sidepanel) plus refine-filter and follow-up-question flows
- `src/background/offscreen.{html,ts}` — `chrome.offscreen` document used for DOM parsing (service workers have no DOMParser)
- `src/sidepanel/` — chat UI (App, ChatWindow, MessageBubble, ProductCard, LoadingIndicator, ChatInput)
- `src/options/` — API key entry page
- Generated placeholder icons (`public/icons/icon{16,32,48,128}.png`) via `scripts/make_placeholder_icons.py` (no ImageMagick/Pillow available) — swap for real branding later
- Moved `manifest.json` into `public/` so Vite copies it into `dist/`; moved page HTML entry points to project root so Vite emits them as `dist/sidepanel.html` / `dist/options.html` matching manifest paths
- Removed the unused `content_scripts` entry (manifest.json) and `content` build target (vite.config.ts) — not needed for MVP since the background service worker fetches Amazon.in directly using host_permissions; revisit in v1.1 for the "activate on product detail pages" nice-to-have
- Verified: `npm install`, `npm run build`, `tsc --noEmit` all clean

### Known follow-ups (Phase 4)
- Amazon.in search/review page selectors in `lib/parse.ts` and the price/rating URL params in `lib/amazon.ts` are best-effort and untested against live Amazon.in — validate and tune against real search/review pages (PRD risk: "Amazon.in changes review page DOM")
- No live browser/extension testing performed yet — load `dist/` as an unpacked extension to verify end-to-end

---

## [Service worker messaging fix] — 2026-06-20

### Fixed
- **Root cause:** background↔sidepanel communication used a long-lived `chrome.runtime.connect` port. MV3 service workers go dormant after ~30s idle and Chrome kills the port when they do — any subsequent `port.postMessage` threw "Attempting to use a disconnected port object" and the side panel froze. Confirmed in the browser: service worker showed "(inactive)" when the error was hit.
- **Fix:** replaced the persistent port entirely with one-shot `chrome.runtime.sendMessage`/`sendResponse` calls. Each message independently wakes the service worker (Chrome keeps it alive until `sendResponse` fires), so there is nothing to disconnect. Progress updates were decoupled into independent fire-and-forget broadcasts (`broadcastProgress`), separate from the request/response pair.
- The service worker going "(inactive)" between requests is now expected and correct MV3 behavior — it wakes up on every new query.

### Changed
- `src/lib/messages.ts` — replaced port-based types (`SidepanelToBackgroundMessage`, `BackgroundToSidepanelMessage`, `SIDEPANEL_PORT_NAME`) with `UserMessageRequest`, `UserMessageResponse`, and `ProgressBroadcast`
- `src/background/service-worker.ts` — `handleUserMessage` now returns the assistant `Message` via `sendResponse`; progress updates go out as independent `broadcastProgress` broadcasts; `chrome.runtime.onConnect` replaced with `chrome.runtime.onMessage`
- `src/sidepanel/App.tsx` — sends each query with `chrome.runtime.sendMessage`, listens for progress broadcasts on a separate `onMessage` listener; no more `chrome.runtime.connect` / port ref

---

## [Success metrics — north star] — 2026-06-21

### Decided
- **North star metric redefined:** purchase conversion attributed to recommendations, not just thumbs-up or click-through. No backend or Amazon order-lookup API exists for third-party apps to observe actual purchases directly, so this is measured via **Amazon Associates tracking tags** on product links — the closest real (non-proxy) signal available without scraping the user's own order history (rejected for privacy/scope reasons).
- **Per-verdict tracking sub-IDs** (`shopassist-bestbuy-21`, `shopassist-good-21`, `shopassist-skip-21`, `shopassist-wait-21`) rather than one tag for all links — lets Associates Central report conversion rate broken down by verdict, directly validating whether the ranking logic itself drives better outcomes.
- **Click-through rate** (grouped by `SearchSession.id`, excluding zero-result searches and question-intent turns) kept as a cheaper leading indicator, not yet instrumented.
- Currently shipped with **placeholder tracking IDs** — no real amazon.in Associates account yet. Links work normally either way; they simply won't attribute conversions until enrolled and real tracking IDs are entered in the options page.

### Built
- `lib/storage.ts`: `AssociateTags` type, `DEFAULT_ASSOCIATE_TAGS` placeholders, `getAssociateTags()`/`setAssociateTags()` (chrome.storage.local)
- `lib/amazon.ts`: `withAssociateTag(url, tag)` — appends/replaces the `?tag=` query param
- `lib/claude.ts`: `analyzeProducts()` now tags each product's `productUrl` with its verdict's tracking ID right after Claude assigns the verdict
- `options/OptionsApp.tsx`: editable per-verdict tracking ID fields, pre-filled with placeholders

### Updated
- `PRD.md` — Success Metrics table: added north-star framing + Associates conversion row, click-through row, marked thumbs-up feedback as not-yet-built

---

## [Friendlier verdicts + capped recommendations] — 2026-06-21

### Decided
- Raw `Verdict` values (`skip`, `wait`) read as judgmental in a consumer-facing card — UI now shows softened labels (Best Buy / Good Option / Not Recommended / Limited Data) while keeping the underlying enum unchanged (it still drives sorting and Associates tag selection)
- Cap default recommendations at **6 product cards per turn**; `skip`-verdict products are hidden by default rather than shown alongside good options
- Skipped products aren't lost — they stay in `SearchSession.products` (the full analyzed set) and surface on request (e.g. "what did you skip") via a new lightweight reveal path that reuses existing analysis with no re-fetch or re-analysis

### Built
- `lib/display.ts` (new): `MAX_DISPLAYED_PRODUCTS = 6`, `getDisplayProducts(session)` — shared pure function used by both the renderer and the backend's summary text, so "what's visible" has one definition
- `lib/types.ts`: `ExtractedIntent.showSkipped`, `SearchSession.showSkipped?`
- `lib/claude.ts`: `extractIntent()` now also classifies whether the user is asking to see left-out products
- `background/service-worker.ts`: new `buildSkippedReveal()` path (checked before the normal intent routing), `buildSummaryText()` now reports the visible count + a note when items were left out
- `sidepanel/components/ProductCard.tsx`: `VERDICT_LABELS` consumer-facing copy, softened `skip` badge color (amber instead of red)
- `sidepanel/components/MessageBubble.tsx`: renders via `getDisplayProducts()` instead of the raw `searchSession.products` list

### Updated
- `PRD.md` — data model: `SearchSession.showSkipped?`, display rule note, verdict-label note

---

## [Live data fixes — Phase 4 in progress] — 2026-06-21

### Fixed (against real amazon.in pages/URLs, not guessed)
- `lib/parse.ts`: review count on search-result cards was always 0 — the selector targeted `span.a-size-base.s-underline-text` but real markup is `span.a-size-mini.puis-normal-weight-text.s-underline-text`; broadened to `span.s-underline-text`. `parseCount()` also didn't handle Amazon's abbreviated format (`(2.3K)` → 2300) or parenthesized counts, only plain comma-grouped numbers — fixed.
- `lib/claude.ts`: `extractIntent()`'s `category` field was generalizing away sub-type words (e.g. "convection microwave oven" → "microwave oven"), which both weakened the Amazon search keyword and let mismatched products (solo microwaves) into results. Tightened the field description to preserve sub-type wording, and `analyzeProducts()`'s system prompt now explicitly checks product title against the requested category/sub-type, verdicting clear mismatches `skip` regardless of review quality.
- `lib/amazon.ts`: price filtering used guessed `low-price`/`high-price` query params — replaced with the confirmed-real `refinements=p_36:<minPaise>-<maxPaise>` format (paise, empty side = unbounded), verified against a real Amazon.in-generated URL (`refinements=p_36:-3000000` for "under ₹30,000"). `RATING_NODE_IDS` (the `rh=p_72:...` rating filter) remains unverified/best-effort — no real evidence yet either way.

### Known follow-ups (Phase 4, still open)
- Sponsored vs. organic prioritization when selecting the top 10 candidates — not yet implemented (currently just `slice(0, 10)` on document order, sponsored slots included)

### Considered and decided against
- **Switching from `/product-reviews/{asin}` to `/dp/{asin}` to also capture Amazon's AI-generated review summary.** Confirmed the summary is server-rendered (visible in View Page Source, not just Inspect), so it's technically scrapable — but the actual `<span>` markup uses a hashed/generated class (`__SAR2l0zNyyuZ`, wrapped in `k-injected`/`k-component=DynamicText-...` framework comments) with no stable `data-hook`/`id`/heading anchor found nearby. Hardcoding that class risked the exact same breakage we just fixed for review counts, likely sooner. Decided to keep the current review-listing URL (`sortBy=helpful&reviewerType=verified_purchase_review`) as-is rather than chase an unstable selector — revisit only if a more stable anchor is found later.
- `RATING_NODE_IDS` rating-filter node IDs still unverified against a live page

---

## [Competitive analysis update] — 2026-06-21

### Added
- `PRD.md` — added BuyScout (buyscout.ai) to the Browser Extensions competitor table: a page-injected shopping copilot with review summarization (pros/cons/patterns from hundreds of reviews) and cross-store price comparison. Gap vs. this product: page-injected/single-product-page scoped rather than category-level search and discovery, cross-store comparison is same-item price tracking rather than ranking distinct competing products against stated criteria, and no conversational/multi-turn interface. Market/India availability not confirmed (buyscout.ai's own browser-extension page is client-side rendered and didn't yield detail via fetch — main site copy suggests it may be primarily a Shopify-merchant-facing tool, unconfirmed).

---

## [Side panel opens on toolbar icon click] — 2026-06-21

### Decided
- Previously the side panel only opened via the right-click context menu on the extension icon — not intuitive for a chat tool. Changed so a single left-click on the pinned toolbar icon opens the panel directly.

### Built
- `src/background/service-worker.ts`: added `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` at the top level of the service worker (runs every time it wakes, idempotent). No manifest changes required — the `sidePanel` permission was already declared.

---

## [Product specs + warranty in ranking] — 2026-06-21

### Decided
- Ranking only had title/price/rating/reviews to work with — no structured product attributes (capacity, cycle options, warranty terms, dimensions). For criteria like "with quick wash" or comparing warranty length, Claude had no authoritative data and could only infer from the freeform title or incidental review mentions — a real hallucination/accuracy risk against the PRD's <3% target, not just a completeness gap.
- Added a third per-product fetch (`/dp/{asin}`) to pull the product detail page's spec tables — confirmed against real markup (`table.a-keyvalue.prodDetTable`, multiple per page: Features & Specs, Measurements, Item details, Materials & Care). Warranty needed no separate selector — it's just another row in the same tables (key `Warranty Description`).
- To bound the latency cost of adding a third fetch, it runs **concurrently** with the existing review fetch per product (`Promise.all([fetchReviews, fetchProductSpecs])`), within the same 200ms-staggered slot — not sequentially after it. Cost is roughly "whichever of the two is slower," not their sum.
- Excluded the "About this item" bullet points from this pass — no confirmed markup yet, lower trust tier than structured specs (seller marketing copy vs. factual attributes), can revisit separately.

### Built
- `lib/amazon.ts`: `buildProductDetailUrl(asin)` → `/dp/{asin}`
- `lib/parse.ts`: `parseProductSpecs(html)` — collects all `table.a-keyvalue.prodDetTable` tables on the page (not just the first), merges `th.prodDetSectionEntry`/`td` rows into one `Record<string,string>`, skipping `Customer Reviews`/`ASIN` keys (duplicate data we already have cleanly elsewhere)
- `lib/types.ts`: `Product.specs?: Record<string,string>`
- `lib/messages.ts` + `offscreen.ts`: new `parse_product_specs` message type
- `background/service-worker.ts`: `fetchReviewsStaggered` → `fetchProductDetailsStaggered`, fetches reviews and specs concurrently per product
- `lib/claude.ts`: `productsToPrompt()` includes a Specs block per product; `analyzeProducts()`'s system prompt now explicitly distinguishes Specs (factual, trust for objective criteria) from Reviews (subjective experience), and treats a hard spec mismatch the same as a category mismatch — skip-verdict regardless of review quality

### Updated
- `PRD.md` — data model: `Product.specs?`

---

## [Sponsored card title bug] — 2026-06-21

### Fixed
- Live testing surfaced a real product card whose title rendered as literally "Sponsored" instead of the product name (a genuinely good LG convection microwave, ₹12,990, 4.4★, 622 reviews — correctly verdicted "Good Option" otherwise, confirming price/rating/reviews/specs extraction and analysis were all unaffected). On sponsored cards, our title selectors apparently land on the "Sponsored" label instead of the real title.
- First instinct was to drop cards with a "Sponsored" title — rejected: sponsorship status isn't a quality signal, and excluding an otherwise well-reviewed, well-matched product just because it was a paid placement is exactly the bias we said we wanted to avoid earlier (PRD risk discussion: ranking should stay 100% review/spec-driven, sponsorship should never be a disqualifier).
- Fixed instead with a fallback: when the primary title selector returns empty or literally "Sponsored," fall back to the product image's `alt` attribute — a near-universal accessibility/SEO convention (alt text = product name) that isn't tied to Amazon's sponsored-vs-organic markup, so it didn't need live-snippet verification the way other selectors have.
- Still pending: the primary title selector itself isn't fixed (still lands on "Sponsored" for these cards, just no longer surfaces it) — real markup for a sponsored card would let us fix that properly and also resolve the still-open "sponsored vs. organic prioritization" item.

---

## [Phase 4 — Evaluate & Iterate] — 2026-06-28

### Evaluated (live testing against real Amazon.in, 2026-06-28)
- Product cards render with correct title, price, rating, and verdict badges ("Best Buy" / "Good Option" / "Limited Data") — confirmed working
- Review counts now correctly parse Amazon's abbreviated format (e.g. "(2.3K)" → 2,300) — previously showed 0
- Price filter now uses the confirmed real `refinements=p_36:<minPaise>-<maxPaise>` format — verified against a real Amazon.in-generated URL
- Category precision fix confirmed: "convection microwave oven" no longer pulls in solo microwave results in the default view (mismatches get `skip` verdict and are hidden)
- Product specs and warranty data appearing in Claude's analysis output (e.g. "Only 1-year standard product warranty", wattage, cycle options) — confirming the `/dp/{asin}` spec-table scraping is working
- Associates tracking tags appended to product links per verdict (`?tag=shopassist-bestbuy-21` etc.) — confirmed via link inspection; no real Associates account yet so conversions won't attribute
- Sponsored-card title fallback working: an LG convection microwave that previously showed "Sponsored" as its title now correctly shows the product name from the image `alt` attribute

### Built
- **"New Search" button** — appears in the panel header whenever there are messages; clears `chrome.storage.session` (via the existing `clearConversation()`) and resets React state. Hidden when the panel is empty (no point offering it before a first search). Disabled while a request is in progress so mid-flight searches can't be aborted. Confirmed working in live testing.

### Known follow-ups (still open)
- **Sponsored card title — primary selector still broken** — the `alt`-text fallback recovers the title, but the root cause (primary title selector landing on the "Sponsored" label) is unresolved. Need live markup of a sponsored card to fix the selector and also complete the organic-first prioritization work.
- **`RATING_NODE_IDS`** — rating filter node IDs (`rh=p_72:...`) are still unverified against a live page
- **"About this item" bullet points** — seller-stated feature bullets on `/dp/{asin}` not yet captured (no confirmed markup)
- **Click-through logging** — instrumentation for the click-through leading indicator is not yet built (noted in PRD success metrics as "not yet instrumented")
- **Thumbs-up feedback widget** — post-MVP, not yet built (noted in PRD success metrics)
- **Amazon Associates enrollment** — placeholder tracking IDs in place; real enrollment in the amazon.in Associates program needed before conversion data flows

### Considered and decided against (this session)
- **Replacing `/product-reviews/{asin}` with `/dp/{asin}` wholesale** to also capture Amazon's AI-generated review summary. The summary is server-rendered (confirmed via View Page Source), but its `<span>` uses a hashed/generated class (`__SAR2l0zNyyuZ`, wrapped in `k-injected`/`k-component=DynamicText-...` framework markers) with no stable `data-hook`/`id`/heading anchor nearby. Decided to keep the proven review-listing URL and add `/dp/{asin}` only for the spec table (a separate, stable-markup decision).
- **Excluding sponsored products entirely** from the candidate pool. Rejected because sponsorship status is not a quality signal — a sponsored product can be genuinely the best pick by review/spec merit. Instead: include them in the pool, rank purely on evidence, apply the image-alt fallback when the title selector lands on the "Sponsored" label. Organic-first prioritization (deprioritize sponsored to backfill slots) is still open but not yet implemented.
- **Scraping the user's "Your Orders" history page** to directly observe purchase conversions. Rejected on privacy and Chrome Web Store policy grounds — reading actual order history is a meaningful step up in sensitivity vs. reading public review pages.

---
