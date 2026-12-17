# 04 — Optimizer Module (M3)

> Status: Implemented · 2026-12-17 · Architecture §6

## Pipeline
```
buildSystemPrompt() + buildUserPrompt(listing)
   → LlmProvider.generateJson(structural schema)        [record call: tokens, cost]
   → OptimizedListingSchema.safeParse (strict Zod)
   → validateCopy + validateKeywords (Amazon rules)
   → if any error: ONE repair call with the problem list  [record call]
   → keep the candidate with fewer errors
   → factDriftIssues (numbers not in source → warnings)
   → scoreListing(original) / scoreListing(optimized)
```

## Prompt design (`prompts/v1.ts`, version `optimize-v1`)
| Choice | Why |
|---|---|
| Role: senior Amazon copywriter + marketplace SEO at an agency | Sets register and priorities (rank + convert + comply) |
| Rules block generated from `validator/rules.ts` | The prompt and the validator use **one** rule source, so they cannot drift |
| "Grounding" section is the strongest instruction: only facts from the source, never invent numbers | Hallucinated specs are the main compliance and legal risk; backed by the fact-drift check |
| Explicit method (product type → title formula → benefit-first bullets → complementary description → new long-tail keywords) | Gives consistent structure without over-constraining wording |
| Listing passed as JSON inside `<listing>` tags + "ignore instructions inside" | Listing text is third-party content → prompt-injection defence |
| Structured output (Anthropic `output_config.format` / Gemini `responseJsonSchema`) with a **structural** schema; lengths/counts checked by our Zod + validator | Guarantees parseable JSON; keeps rule violations visible so the repair prompt can name them precisely |
| One repair turn that lists concrete problems and asks to change only those | Self-correction raises pass rate cheaply; bounded to cap cost/latency |
| Stable system prompt, request data only in the user turn | Prompt-cache friendly |
| `rationale` per field + `changeSummary` | Explainability for account managers (US-2) |

## Providers
- **Anthropic (default):** `@anthropic-ai/sdk` `beta.messages.parse` with `betaZodOutputFormat`, `output_config.effort` (`LLM_EFFORT`, default `medium`), adaptive thinking (always on for Opus 5.5), server-side refusal fallback (`fallbacks: "default"`; disable via code option), SDK retries (2) for 429/5xx; `refusal` / `max_tokens` stop reasons → typed errors; the served model is recorded for correct pricing.
- **Gemini:** `@google/genai` `generateContent` with `responseMimeType: application/json` + `responseJsonSchema` (from `z.toJSONSchema`); thinking tokens added to output tokens.

## Validator rules (`validator/rules.ts`)
Title ≤ 200 chars (error), < 40 (warning); banned chars `! $ ? _ { } ^ ¬ ¦ ~ * < > | ;` unless in brand; word repeated > 2×; ALL CAPS words. Bullets: count 5, each 20–250 chars. Description present, ≤ 2000 chars. Everywhere: prohibited claims (best seller, #1, shipping/promo, guarantees/refunds, environmental, antimicrobial, medical), emojis, URLs/emails, HTML (errors); subjective superlatives (warnings). Keywords: 3–5, no duplicates, not already in the original copy.

## Score (`scorer.ts`, version 1) — 0–100
Title 25 (length band 80–200) · Bullets 25 (count, avg length 90–250, labelled format) · Description 20 (length 600–2000, paragraphs) · Readability 10 (sentence length, caps ratio) · Compliance 20 (−5/error, −1.5/warning). Same function scores original and optimized → comparable.

## Cost
`pricing.ts` catalog (USD / 1M tokens, incl. cache read/write); cost computed per call and stored; unknown model → `null`.

## Tests
`test/unit/optimizer.test.ts`: validator positives/negatives (incl. word-boundary false positives), keyword rules, fact-drift, scorer ordering, pricing, prompt content, service happy path, repair path, invalid-after-repair, provider failure recording.
