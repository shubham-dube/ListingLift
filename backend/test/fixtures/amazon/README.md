# Amazon page fixtures

| File | What it represents | Origin |
|---|---|---|
| `captcha.html` | Robot-check page served with HTTP 200 to a datacenter IP | **Real** response captured 2026-12-17 |
| `product-standard.html` | Standard product page (title, bullets incl. hidden "make sure this fits", description, brand, breadcrumb, hi-res image) | Synthetic, modelled on Amazon's DOM ids/classes |
| `product-book.html` | Book page: no bullets, description in `#bookDescription_feature_div` | Synthetic |
| `product-aplus-only.html` | No bullets/description, copy only in A+ content; canonical ASIN differs (variation redirect) | Synthetic |
| `not-found.html` | "Looking for something?" 404 page | Synthetic |
| `dog-page.html` | 503 "Sorry! Something went wrong!" | Synthetic |

When a live page fails to parse, save it here (strip scripts/tracking), add a test, then fix `parser/selectors.ts`.
