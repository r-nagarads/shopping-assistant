# Capstone — Shopping Assistant Chrome Extension

## What this is
AI-powered Chrome extension for Indian shoppers that lets users have a natural language conversation to discover, compare and get a best buy recommendation for home appliances on Amazon.in. The extension autonomously fetches reviews from the top 10 matching products and synthesises a ranked recommendation — all from a chat interface in the side panel.

## Market
- **MVP market:** India
- **MVP platform:** Amazon.in only
- **MVP category:** Home appliances
- **MVP language:** English reviews only
- **MVP interface:** Conversational chat (multi-turn) as primary interface
- **Expansion (post-MVP):** Add Flipkart → comparison tab → Amazon US + Walmart

## Stack
- Chrome Extension Manifest V3
- React + Vite + TypeScript (side panel UI)
- Tailwind CSS
- Claude API (`claude-haiku-4-5` — low latency, cost-efficient)
- `chrome.storage.session` for caching conversation + results per session

## Key product decisions
- **Primary interface:** Chat side panel — works from any page, user types natural language queries
- **No separate Compare tab for MVP** — comparison is surfaced inside the chat response as ranked product cards
- **Multi-turn conversation** — Claude retains context within the session so users can refine queries ("now show only Samsung", "filter under ₹25,000")
- **Agentic fetch flow** — Claude extracts intent from query → extension constructs Amazon.in search URL → fetches top 10 results → fetches reviews in parallel → Claude synthesises and responds
- **No backend** — all fetching happens from the browser using the user's session/cookies
- **No RAG** — reviews fetched in real-time and passed as context; no vector store needed
- **Parallel fetching** — all 10 product review pages fetched with 200ms stagger to avoid rate limiting
- Review endpoint: `amazon.in/product-reviews/{ASIN}?sortBy=helpful&reviewerType=verified_purchase_review`

## Conversational flow
1. User opens side panel (any page)
2. Types natural language query: *"Find me a front-load washing machine under ₹30,000 with 4.5 stars and 7kg capacity"*
3. Claude extracts: category, price range, specs, min rating
4. Extension constructs Amazon.in search URL with filters
5. Fetches top 10 results → fetches reviews for each in parallel
6. Claude ranks by criteria + synthesises → responds with ranked product cards + best buy verdict
7. User follows up: *"Show me only LG or Samsung"* → Claude re-filters from existing context
8. User follows up: *"What about warranty on the top pick?"* → Claude answers from review data

## Product roadmap
| Phase | Scope |
|-------|-------|
| MVP | Amazon.in, home appliances, English, multi-turn chat |
| v1.1 | Amazon.in, all categories |
| v1.2 | Add comparison tab (side-by-side product view) |
| v1.3 | Add Flipkart — first cross-platform tool in India |
| v2.0 | Amazon.com + Walmart (US expansion) |
| v3.0 | Personalisation — price vs. quality weighting per user |

## Project phases (Capstone)
1. Scope & Research — done
2. Design (UI flow + data model) — done
3. Build & AI Integration — next
4. Evaluate & Iterate

## Data model summary
Conversation → Message[] → SearchSession → Product[] → Review[] + ProductAnalysis
ComparisonResult holds ranked products and best buy ASIN.
See PRD.md for full data model.

## Success metrics
| Metric | Target |
|--------|--------|
| Recommendation accuracy (user thumbs up) | ≥80% |
| Review summary completeness | ≥90% |
| Hallucination rate | <3% |
| End-to-end latency (query to response) | <12s |
| Conversation relevance (follow-up correctly understood) | ≥85% |
| Page coverage | Works on 20 home appliance searches on Amazon.in |

## Working style
- Respond in a clear and structured manner
- Always share the plan before building or coding
- Always ask for clarification or questions before proceeding

## Conventions
- All LLM calls go through a single `src/lib/claude.ts` module
- Content scripts are in `src/content/`
- Side panel UI is in `src/sidepanel/`
- Background service worker is in `src/background/`
- Never commit API keys — user enters their Anthropic API key via extension options page, stored in `chrome.storage.local`
