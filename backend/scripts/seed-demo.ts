/**
 * Seeds the local database with a realistic, fully processed run so the UI can be
 * explored without an LLM key or network access.
 *
 * It runs the REAL pipeline (run service, parser, validator, fact check, scorer,
 * repositories): only the two external edges are replaced. The listing comes from
 * a real Amazon page saved under test/fixtures, and the "model" returns canned copy.
 * Provider calls are recorded with zero cost and the provider id `demo`.
 *
 *   pnpm --filter @listinglift/backend seed:demo
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import { loadConfig } from '../src/config/env';
import { buildContainer } from '../src/container';
import { interpretPage } from '../src/modules/listing-source/html-listing-source';
import type { ListingRequest, ListingResult, ListingSource } from '../src/modules/listing-source';
import type { LlmProvider, LlmRequest, LlmResponse } from '../src/modules/optimizer';
import type { RunDispatcher } from '../src/modules/runs/dispatcher';

const FIXTURE = fileURLToPath(new URL('../test/fixtures/amazon/live-B0D1XD1ZV3.html', import.meta.url));

class FixtureSource implements ListingSource {
  readonly id = 'demo_fixture';
  async fetch(req: ListingRequest): Promise<ListingResult> {
    const startedAt = new Date();
    const listing = interpretPage(readFileSync(FIXTURE, 'utf8'), 200, req.asin);
    req.record?.({
      operation: 'fetch_listing', provider: 'demo_fixture', model: null, attempt: 1, status: 'succeeded',
      errorCode: null, httpStatus: 200, inputTokens: null, outputTokens: null, cacheReadTokens: null,
      cacheWriteTokens: null, costUsd: 0, startedAt, durationMs: Date.now() - startedAt.getTime(),
    });
    return { listing, source: 'demo_fixture' };
  }
}

const DEMO_OUTPUT = {
  title:
    'Apple AirPods Pro 2 Wireless Earbuds with Active Noise Cancellation, Hearing Aid Feature, Transparency Mode, Personalized Spatial Audio, H2 Chip, USB-C MagSafe Charging Case',
  bullets: [
    'Hearing health built in: Take a validated Hearing Test, use the clinical-grade Hearing Aid feature, and turn on active Hearing Protection, all from the earbuds you already wear every day.',
    'Smarter noise control: Active Noise Cancellation removes up to 2x more background noise, Adaptive Audio blends it with Transparency mode, and Conversation Awareness lowers volume when you speak.',
    'Immersive sound and clearer calls: The Apple H2 chip and a custom low-distortion driver deliver crisp highs and rich bass, while Voice Isolation keeps your voice clear on calls in loud places.',
    'Comfortable, secure fit: Four pairs of silicone ear tips (XS, S, M, L) create an acoustic seal for all-day comfort, and the earbuds and case are IP54 dust, sweat and water resistant.',
    'Up to 30 hours with the case: Get up to 6 hours of listening per charge with noise cancellation on, and charge the MagSafe case with USB-C, an Apple Watch charger or a Qi-certified pad.',
  ],
  description:
    'AirPods Pro 2 bring the next level of listening to your everyday routine. Active Noise Cancellation removes up to twice as much background noise, Transparency mode lets the world back in when you need it, and Adaptive Audio switches between the two automatically as your surroundings change.\n\nThe Apple-designed H2 chip and a custom low-distortion driver produce clear highs and full bass, and Personalized Spatial Audio with dynamic head tracking places sound all around you. Voice Isolation keeps calls clear even in loud environments.\n\nAirPods Pro 2 also support your hearing health with a Hearing Test, a clinical-grade Hearing Aid feature and active Hearing Protection. Four sizes of silicone tips give a secure, comfortable fit, and the IP54 rating covers dust, sweat and water.\n\nThe MagSafe Charging Case adds Precision Finding, a built-in speaker and a lanyard loop, and charges with USB-C, an Apple Watch charger, a MagSafe charger or a Qi-certified charger, for up to 30 hours of total listening time.',
  keywords: [
    { term: 'noise cancelling earbuds', rationale: 'High-volume generic search for the core benefit; the original title never used the phrase shoppers type.' },
    { term: 'wireless earbuds for iphone', rationale: 'Strong purchase-intent query from the target audience; matches the ecosystem features in the copy.' },
    { term: 'earbuds with hearing aid', rationale: 'Growing niche query that this product uniquely satisfies.' },
    { term: 'usb-c airpods case', rationale: 'Distinguishes this model from older Lightning versions that shoppers compare against.' },
  ],
  rationale: {
    title:
      'Keeps brand and model first, replaces the vague "Bluetooth Headphones" and "High-Fidelity Sound" with searchable features, and names the USB-C MagSafe case that differentiates this model, while staying under 200 characters.',
    bullets:
      'Ten bullets with marketing-style ALL-CAPS headers were consolidated into the five Amazon displays. Each now leads with the benefit, keeps every fact from the original, and drops the asterisks and legal-disclaimer bullet.',
    description:
      'The live page has no product description (A+ content only), so a four-paragraph description was written from the listing facts: noise control, sound, hearing health, then fit and charging.',
  },
  changeSummary:
    'Consolidated 10 bullets into 5 benefit-led bullets within limits, made the title more searchable without losing brand or model, added a full description where the page had none, and suggested 4 high-intent keywords. No new claims were introduced.',
};

class DemoLlm implements LlmProvider {
  readonly id = 'demo';
  readonly model = 'canned-demo-output';
  async generateJson<T>(_req: LlmRequest<T>): Promise<LlmResponse> {
    return {
      data: DEMO_OUTPUT,
      model: this.model,
      stopReason: 'end_turn',
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
    };
  }
}

class CollectingDispatcher implements RunDispatcher {
  ids: string[] = [];
  dispatch(id: string) {
    this.ids.push(id);
  }
  async drain() {}
}

async function main() {
  const config = loadConfig({ ...process.env, NODE_ENV: 'test' });
  const dispatcher = new CollectingDispatcher();
  const logger = Fastify({ logger: false }).log;
  const container = buildContainer(config, logger, {
    listingSource: new FixtureSource(),
    llm: new DemoLlm(),
    dispatcher,
  });
  try {
    const { run } = await container.runService.create({ input: 'B0D1XD1ZV3', marketplace: 'US', forceRefresh: true });
    for (const id of dispatcher.ids.splice(0)) await container.runService.execute(id);
    const done = await container.runService.getRun(run.id, true);
    console.log(`Seeded run ${done.id}: status=${done.status} score ${done.result?.originalScore} → ${done.result?.optimizedScore}`);
    if (done.result?.issues.length) console.log('Issues:', done.result.issues);
  } finally {
    await container.dbHandle.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
