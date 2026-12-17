# 02 — How to get Amazon listing data reliably

> Status: **Research complete → decision in ADR-0004** · 2026-12-17
> Question from owner: how do other products get Amazon data, and what is the ideal way for ListingLift?

---

## 1. What we need

For one ASIN on one marketplace, on demand (user-initiated, seconds not hours): **title, bullet points (ordered), product description**, plus nice-to-have context (brand, category path, main image). Volume: low to medium (tens to thousands of lookups/day). Freshness: the *current live* copy — stale copy makes the optimization pointless.

## 2. How the market does it

| Who | How they get Amazon data | Notes |
|---|---|---|
| **Helium 10, Jungle Scout, DataDive, SellerSprite** | A **mix**: Amazon's official APIs (SP-API) for data from sellers who connect their accounts, **large-scale crawling through proxy networks**, panel/clickstream data, and models on top for estimates | Seller-connected features (profits, inventory) use SP-API; product research and listing tools rely on crawled catalog data. Helium 10's own page on data sources gives no technical detail; the mix is described by third parties |
| **Keepa** | Runs its **own continuous crawler** over Amazon and sells the history via a token-metered API (product object includes title, features/bullets, description when collected) | Data can lag between crawls; good for history, not guaranteed "live" |
| **Data vendors** — Rainforest (now owned by ScraperAPI/Traject), Oxylabs, Bright Data, ScraperAPI, ScrapingBee, Zyte, Apify actors, Easyparser | Operate **residential/mobile proxy pools + headless browsers + CAPTCHA handling + maintained parsers**, sold as an API. Two flavours: **structured JSON** ("amazon_product" endpoints that return title, bullets, description already parsed) or **raw HTML** you parse yourself | Pay per successful request (roughly $0.5–$3 per 1K results depending on vendor/plan). They absorb anti-bot work and DOM changes |
| **Affiliate sites / price comparison** | **PA-API 5** → replaced by the **Creators API** in 2026 (PA-API retired around April–May 2026) | Needs an Associates account with qualifying sales; returns title and feature bullets but is aimed at affiliate display, not full listing copy |
| **Agencies & brand tools (SalesDuo-like)** | **SP-API Catalog Items** (`GET /catalog/2022-04-01/items/{asin}`) with the brand's authorization; attribute data (incl. bullet points and description as product-type attributes) is fullest for **brand owners** | Official, ToS-safe, stable schema, 2 req/s. Requires seller/vendor authorization per client — exactly the relationship an agency has |

**Takeaway:** nobody serious relies on naked requests from their own servers. Serious products either (a) use **official APIs where they have authorization**, or (b) **buy access through a provider that runs the proxy/anti-bot infrastructure**, and they always **cache**.

## 3. What we measured

From a cloud container (datacenter IP), a direct `GET https://www.amazon.com/dp/<ASIN>` with full browser headers returned **HTTP 200 with a 3.7 KB CAPTCHA page** for 2/2 ASINs. Cloud Run IPs will behave the same. A direct fetch works from residential IPs (a developer laptop) and is fine for local development, but **cannot be the production path**.

## 4. Options compared

| Criterion | Direct HTML | Raw-HTML proxy API + our parser | Structured scraping API | SP-API Catalog | Creators API / Keepa |
|---|---|---|---|---|---|
| Works from Cloud Run | ❌ CAPTCHA | ✅ | ✅ | ✅ | ✅ |
| Live data | ✅ | ✅ | ✅ | ✅ (catalog data, near-live) | ⚠️ limited / crawl lag |
| Title + bullets + description | ✅ | ✅ | ✅ (vendor-dependent field names) | ✅ for authorized brands | ⚠️ no full description |
| Any ASIN | ✅ | ✅ | ✅ | ⚠️ richest for own/client brands | ✅ |
| Parser maintenance | ours | ours | vendor's | none | none |
| Cost | free | per request | per request | free | subscription / eligibility |
| ToS / compliance | ⚠️ | ⚠️ (vendor's risk model) | ⚠️ | ✅ | ✅ |
| Satisfies brief ("fetch from the page") | ✅ | ✅ | ⚠️ indirectly | ❌ | ❌ |

## 5. Recommendation: a tiered provider chain behind one port

```
ListingSource (port) → returns a normalized ParsedListing
  ├─ direct_html      our fetch + our parser        free; dev & first try
  ├─ scraper_html     vendor fetch (proxies/anti-bot) + our parser   production default
  ├─ scraper_structured  vendor's parsed JSON → mapped   alternative / cross-check
  └─ sp_api           official, for authorized client brands      future (agency mode)
```

1. **Keep our own parser as the core** (selector cascade + CAPTCHA/not-found detection, fixture-tested). It is what the brief asks for, and it means one consistent output whatever the transport.
2. **Transport is pluggable.** `direct_html` and `scraper_html` differ only in *how the HTML is fetched*. A vendor fetcher (ScraperAPI first: simple `GET ?api_key&url&country_code`; others like ScrapingBee, Zyte, Oxylabs, Bright Data are drop-in adapters) handles proxies, retries and CAPTCHA.
3. **Chain order by config** (`LISTING_SOURCES=direct_html,scraper_html`): try free first, fall through only on *blocking* failures (`FETCH_BLOCKED` / `FETCH_FAILED`), stop on `PRODUCT_NOT_FOUND`. In production with a key, the owner can set `scraper_html` first to save latency.
4. **Structured vendor endpoints** are added as `scraper_structured` adapters when we want to offload parsing entirely; they map vendor JSON into the same `ParsedListing`.
5. **SP-API** is the long-term "agency mode" source — official and compliant for client brands — added when accounts exist.
6. **Cache** every successful fetch as a content-hashed snapshot (DB design §4.2) with a TTL, so repeat runs cost nothing and never hit Amazon.
7. **Be a good citizen:** user-initiated single-page fetches only, rate-limited, cached, no crawling, honest `User-Agent` handling in docs.

## 6. Parser design notes (from DOM research)

| Field | Selector cascade (first non-empty wins) |
|---|---|
| Title | `#productTitle` → `#title` → `meta[name="title"]` → `<title>` (strip `"Amazon.com: "` prefix and `": <Category>"` suffix) |
| Bullets | `#feature-bullets ul li:not(.aok-hidden) span.a-list-item` → `#featurebullets_feature_div li span.a-list-item` → `#productFactsDesktopExpander ul li span.a-list-item` → `#feature-bullets-btf li` |
| Description | `#productDescription` (text, `<p>` joined) → `#bookDescription_feature_div noscript` / `[data-a-expander-name="book_description_expander"]` → `#aplus_feature_div` / `#aplus` text (flag `DESCRIPTION_FROM_APLUS`) |
| Brand | `#bylineInfo` (strip "Visit the … Store", "Brand: ") |
| Category | `#wayfinding-breadcrumbs_feature_div ul li a` |
| Image | `#landingImage[data-old-hires]` → `#landingImage[src]` → `#imgBlkFront[src]` |
| Resolved ASIN | `link[rel=canonical]` `/dp/<ASIN>` → `input#ASIN[value]` |

Page classification before parsing: CAPTCHA (`form[action*="validateCaptcha"]`, "Enter the characters you see below", "Sorry, we just need to make sure you're not a robot"), dog page / "Sorry! Something went wrong!", not-found ("Looking for something? … not a functioning page"), and "no title found" (`PARSE_FAILED`).

Bullet clean-up: drop "Make sure this fits by entering your model number.", "› See more product details", empty items; collapse whitespace; decode entities.

## Sources
- [Helium 10 — How does Helium 10 get its data?](https://kb.helium10.com/hc/en-us/articles/360007907533)
- [RevenueGeeks — How Helium 10 gets its data](https://revenuegeeks.com/how-does-helium10-get-data/)
- [Threecolts — how listing/keyword tools source data](https://www.threecolts.com/blog/?p=9788)
- [Amazon SP-API — Catalog Items API v2022-04-01 reference](https://developer-docs.amazon.com/sp-api/docs/catalog-items-api-v2022-04-01-reference)
- [Amazon SP-API — Catalog Items v2020-12-01 use-case guide](https://developer-docs.amazon.com/sp-api/docs/catalog-items-api-v2020-12-01-use-case-guide)
- [Amazon — PA-API 5 deprecation / Creators API](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/paapiv5-deprecation)
- [DEV — PA-API v5 shutting down April 30, 2026](https://dev.to/th3nate/amazon-pa-api-v5-is-shutting-down-april-30-2026-here-is-what-changes-at-the-auth-layer-22ek)
- [Keepa API — product object (Python client docs)](https://keepaapi.readthedocs.io/en/latest/api/backend/models/keepa.models.backend.Product.html)
- [Oxylabs — best Amazon scraper APIs](https://oxylabs.io/blog/best-amazon-scraper-api)
- [SocialCrawl — Amazon product data APIs pricing 2026](https://www.socialcrawl.dev/blog/best-amazon-product-data-apis-2026)
- [ApiSerpent — Best Amazon scraping APIs 2026](https://apiserpent.com/blog/best-amazon-scraping-api-2026)
- [ScraperAPI — Amazon CAPTCHA](https://www.scraperapi.com/web-scraping/amazon/bypass-captcha/)
