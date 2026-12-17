# 01 — Problem & Feature Research

> Status: **Draft for review** · Phase 1 (Research) · Last updated: 2026-12-17
> Input: `SalesDuo AI Engineering Intern Assignment` (copied verbatim in `docs/product/00-assignment-brief.md`)

This document turns the assignment into a product problem, researches each capability, and lists the options with a recommendation. It feeds the scope proposal (`docs/product/01-scope-proposal.md`) and, after sign-off, the PRD.

---

## 1. The problem, restated as a product

Brands and agencies such as SalesDuo manage hundreds of Amazon listings. Listing copy (title, bullets, description) drives both **search ranking** (A9/A10 and Rufus/semantic search index this text) and **conversion**. Rewriting copy by hand is slow, hard to keep compliant with Amazon's changing style rules, and hard to track over time.

**Product:** paste an ASIN → see the live listing → get an AI-optimized, *policy-compliant* version side by side → keep a versioned history per ASIN.

**Primary users**
| Persona | Job to be done | What "good" means to them |
|---|---|---|
| Listing / catalog specialist (agency) | Produce a better listing quickly for a client ASIN | Copy is ready to paste into Seller Central, passes Amazon rules first time |
| Account manager | Show the client what changed and why | Clear before/after, rationale, history |
| Brand owner | Self-serve improvement | Simple, trustworthy, no invented claims |

---

## 2. Capability research

### 2.1 Fetching the live listing by ASIN

**ASIN facts.** 10 characters, `[A-Z0-9]`. Most non-book ASINs start with `B0`; books use the ISBN-10 as the ASIN. The same ASIN may exist on several marketplaces (`amazon.com`, `amazon.in`, `amazon.co.uk`, …) with different copy, so **marketplace is part of the identity** of a listing.

**Options**

| Option | How | Pros | Cons |
|---|---|---|---|
| A. Direct HTTP + HTML parser (Cheerio) | `GET https://www.amazon.<tld>/dp/<ASIN>` with browser-like headers, parse DOM | Fast (~1 s), cheap, no browser; satisfies "fetch directly from the Amazon page" | Amazon serves CAPTCHA/503 to datacenter IPs; markup varies |
| B. Headless browser (Playwright) | Render page, read DOM | Handles JS-rendered parts, more human-like | Heavy (RAM/CPU), slower (5–15 s), still blocked from datacenter IPs |
| C. Scraping/proxy API (ScraperAPI, Oxylabs, Bright Data, ScrapingBee…) | Same HTML via residential proxies | High success rate from cloud hosts | Paid, extra vendor, keys |
| D. Amazon SP-API Catalog Items | Official API, returns `item_name`, `bullet_point`, `product_description` attributes | Official, ToS-safe, stable schema | Needs a seller account + app registration; not "from the page" |
| E. Product Advertising API | Official affiliate API | Official | Needs qualifying Associates account; limited fields; API being phased over to newer programs (verify before use) |

**Recommendation:** a **pluggable `ListingSource` provider chain** (Strategy + Chain of Responsibility):
1. `DirectHtmlSource` (A) — default, required by the brief.
2. `ProxyApiSource` (C) — optional, enabled by env key; used automatically when (A) is blocked. This is what makes the **deployed** app reliable, because Render/Railway IPs are frequently challenged by Amazon.
3. `SpApiSource` (D) — designed-for, implemented later (P2). An agency like SalesDuo already has SP-API access for client brands, so this is the long-term production path.
4. A **cache** in front (MySQL snapshot table, TTL e.g. 6 h) so repeated runs don't re-hit Amazon.

**Empirical check (2026-12-17, from a cloud container):** plain `GET /dp/<ASIN>` with browser-like headers returned **HTTP 200 + a 3.7 KB CAPTCHA page** (`validateCaptcha`) for both test ASINs — no title, no bullets. This confirms that from datacenter IPs option A alone is **not reliable**, and that CAPTCHA must be detected on *200* responses, not only on 503. A proxy/scraping-API fallback (C) is therefore needed for the hosted app. (Headless-browser behaviour from the same IP is not yet tested.)

Playwright (B) is kept as an optional provider, not default: it costs a lot of memory on small hosts and does not solve IP reputation.

**Anti-bot & edge cases to handle (all must produce a typed, user-friendly error, never a crash):**
| Case | How to detect | Handling |
|---|---|---|
| CAPTCHA / robot check | `form[action*="validateCaptcha"]`, text "Enter the characters you see below", `/errors/validateCaptcha` | Classify `BLOCKED`; retry with backoff + rotated headers; fall through to next provider |
| 503 "dogs of Amazon" / throttling | HTTP 503, 429 | Retry with exponential backoff + jitter (max 2–3) |
| Invalid / dead ASIN | HTTP 404, "Page Not Found" | `NOT_FOUND`, no retry |
| Redirect to another ASIN (variation parent/child) | Final URL / canonical link ≠ requested ASIN | Record `resolvedAsin`, warn in UI |
| Bullets missing or in new layout | `#feature-bullets ul li span.a-list-item`, fallback `#productFactsDesktopExpander`, `#feature-bullets-btf` | Selector cascade; empty list is valid (warn) |
| Description missing or in A+ only | `#productDescription`, `#bookDescription_feature_div`, `#aplus` / `#aplus_feature_div` text | Cascade; flag `descriptionSource = 'aplus' | 'none'` |
| Title missing | `#productTitle`, fallback `meta[name=title]`, `<title>` | If no title at all → `PARSE_FAILED` |
| Region / language | Marketplace TLD; `Accept-Language`; currency cookie | Marketplace chosen by user, default from config |
| Whitespace / HTML entities / hidden "›" helper text | — | Normalizer: decode entities, collapse whitespace, drop boilerplate like "Make sure this fits by entering your model number." |

Parser must be **fixture-tested**: store sanitized HTML snapshots of real pages (normal, CAPTCHA, book, A+-only, no-bullets) under `backend/test/fixtures/amazon/` and assert extracted output. Selectors live in **one versioned config file**, so a markup change is a one-file fix.

**Legal / ethics note.** Amazon's Conditions of Use restrict automated access. For a production product the SP-API path is the compliant one; scraping is rate-limited, cached, single-page, user-initiated, and documented as such in the README.

### 2.2 AI listing optimization

**Amazon copy rules researched (to encode as prompt constraints *and* as a deterministic validator):**

*Title* (policy effective 21 Jan 2025)
- ≤ **200 characters** incl. spaces (some categories lower; apparel cited at 125). Amazon recommends keeping the key information in the first ~80 characters for mobile truncation.
- Banned characters unless part of brand: `! $ ? _ { } ^ ¬ ¦` (some sources add `~ * # < > |` and emoji).
- No word repeated more than **twice** (excluding articles/prepositions/conjunctions).
- No promotional/subjective phrases ("best seller", "free shipping", "hot sale", "100% guaranteed").
- One reported 2026 change (≤ 75 chars for most categories from 27 Jul 2026) is **unverified** — we make the limit a per-marketplace/category config value, not a hard-coded number.

*Bullets* (update effective 15 Aug 2024)
- Up to 5 bullets (we generate exactly 5), each recommended ≤ ~250 characters, start with capital letter, no emojis/special characters, no ending punctuation clutter.
- No guarantees/refund promises, no shipping/pricing/promo info, no seller contact info or links, no unverifiable claims ("best", "#1", "eco-friendly", "antibacterial", "FDA approved", medical/health claims).

*Description*
- ≤ 2,000 characters, plain text (HTML mostly ignored/stripped), same prohibited-claims policy.

*Keywords*
- 3–5 new, high-intent keywords not already in the original copy; backend "search terms" field is ≤ 249 bytes — a useful export target.

**Model integration options**

| Concern | Choice | Reason |
|---|---|---|
| Provider | Provider-agnostic `LlmProvider` interface; adapters for **Gemini** and **OpenAI** (Anthropic optional) | Brief allows any; swapping is config-only |
| Structured output | Native JSON-schema mode (Gemini `responseSchema`, OpenAI structured outputs) **plus** Zod validation of the response | Never trust raw text; schema is single source of truth (shared with frontend types) |
| Repair | On schema/compliance failure: one corrective retry with the validator's error list fed back | Self-correction is cheap and raises pass rate |
| Grounding | Prompt forbids inventing specs; post-check that numbers/units in output exist in source ("fact-drift check") | Prevents hallucinated claims — main compliance risk |
| Determinism | Low temperature (0.3–0.5), versioned prompts stored with each run | Reproducibility and A/B of prompts |
| Cost/latency | One call per run (~3–8 s); token counts and latency stored per run | Observability and cost control |

**Prompt design direction (to finalize in the AI design doc):** system prompt = role + Amazon rules as an explicit checklist; user prompt = delimited JSON of the original listing (treated as data, which also defends against prompt injection hidden in listing text); output = JSON schema with `title`, `bullets[5]`, `description`, `keywords[3..5]` each with a short `rationale`, plus `changeSummary`.

### 2.3 Side-by-side comparison UI

What competitors do (reference only, do not copy): Helium 10 Listing Builder and Jungle Scout Listing Builder show an editor with keyword coverage and character counters; ZonGuru/DataDive show listing scores; Amazon's own Seller Central AI tool suggests copy inline. Generic UX references for quality: GitHub/Linear diff views, Vercel/Stripe dashboard clarity.

Ideas worth building:
- Two aligned columns (Original | Optimized) per section, stacked on mobile.
- **Word-level diff highlighting** (toggle) so changes are obvious.
- **Live character counters vs. limits** with colour state, and per-field **compliance badges** from the validator.
- **Listing score** (0–100) for original and optimized, broken down (length, keyword coverage, readability, compliance) — shows the improvement at a glance.
- Rationale tooltips ("why this change"), copy-per-field and "copy all for Seller Central" / export.
- Progress stepper while running: *Fetching listing → Optimizing → Validating → Saved* (streamed via SSE).

### 2.4 Persistence & history

- Separate **what Amazon showed** (listing snapshot) from **what we generated** (optimization run). A run references the snapshot it used; repeated runs on an unchanged listing share one snapshot (content hash), which also lets us **detect when the live listing changed** between runs.
- Store prompt version, model, provider, tokens, latency, status, error code per run — needed for debugging and cost reporting.
- History view: list of ASINs (last run, run count, score trend) → per-ASIN timeline → open any run → compare any two runs.
- Bullets and keywords are ordered lists: normalized child tables (queryable, constraint-friendly) vs. MySQL `JSON` columns (simpler). Trade-off decided in the DB design doc.

### 2.5 Non-functional needs (production grade)

| Area | Approach |
|---|---|
| Latency | Fetch 1–3 s + LLM 3–10 s → run as an **async job** with status polling/SSE, not one long blocking request |
| Reliability | Typed error taxonomy, retries with backoff, timeouts on every outbound call, idempotent run creation |
| Abuse/cost | Rate limiting per IP/key, request validation (Zod), max concurrent runs, snapshot cache |
| Security | Helmet, strict CORS, no secrets in repo, parameterized SQL only, output treated as untrusted when rendered |
| Observability | Structured logs (pino) with request/run IDs, `/health` + `/ready`, per-run metrics in DB |
| Testability | Ports/adapters so fetcher and LLM are mockable; fixture HTML; integration tests against real MySQL in Docker |
| Deployability | Docker for backend, migrations run on deploy, 12-factor config, frontend as static build |
| Auth | Not in brief. Design the schema with a `workspace_id` seam so multi-tenant auth can be added without migration pain (P2) |

---

## 3. Key risks

| Risk | Impact | Mitigation |
|---|---|---|
| Amazon blocks the deployed server's IP | Core flow fails in the demo | Proxy-API provider fallback; cached snapshots; clear error state; demo ASIN pre-warmed |
| LLM returns invalid JSON or non-compliant copy | Bad output | Schema mode + Zod + validator + one repair retry |
| LLM invents claims | Policy violation | Grounding rules + fact-drift check + compliance flags in UI |
| Markup changes | Parser breaks | Selector cascade in one config file + fixture tests |
| Free-tier hosting cold starts / MySQL limits | Slow demo | Health-check warm-up; choose host with managed MySQL (Railway/Aiven) |

## Sources
- [Amazon — Product title requirements and guidelines](https://sellercentral.amazon.com/gp/help/external/GYTR6SYGFA5E3EQC)
- [Search Engine Land — Amazon's 2025 title policy update](https://searchengineland.com/?p=450485)
- [SellerLabs — Amazon product title rules](https://www.sellerlabs.com/knowledge-base/amazon-product-title-rules-length-prohibited-characters-and-formatting/)
- [SPS Commerce — New Amazon title requirements 2025](https://www.spscommerce.com/community/articles/new-amazon-product-title-requirements-2025)
- [Amazon — Product detail page rules](https://sellercentral.amazon.com/help/hub/reference/external/G202024200)
- [eComEngine — Amazon bullet point guidelines](https://www.ecomengine.com/blog/amazon-bullet-point-guidelines)
- [Search Engine Land — Banned terms on Amazon](https://searchengineland.com/banned-terms-on-amazon-what-keywords-can-trigger-listing-flags-457728)
- [ScrapeOps — Scrape Amazon with Puppeteer](https://scrapeops.io/puppeteer-web-scraping-playbook/nodejs-puppeteer-scrape-amazon)
- [Browserless — Amazon CAPTCHA and bot detection](https://www.browserless.io/blog/how-to-bypass-amazon-captcha)
