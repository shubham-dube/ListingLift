/**
 * Live check of the listing source chain against real Amazon pages.
 * Usage: pnpm smoke:fetch B08N5WRWNW [US]
 * Not part of the test suite (network + third-party dependent).
 */
import type { MarketplaceCode } from '@listinglift/shared';
import { loadConfig } from '../src/config/env';
import { buildListingSource } from '../src/container';
import { CallRecorder } from '../src/lib/call-recorder';

const [asin = 'B08N5WRWNW', marketplace = 'US'] = process.argv.slice(2);
const config = loadConfig({ NODE_ENV: 'test', ...process.env });
const source = buildListingSource(config);
const recorder = new CallRecorder();

source
  .fetch({ asin, marketplace: marketplace as MarketplaceCode, record: recorder.record })
  .then((result) => console.log(JSON.stringify(result, null, 2)))
  .catch((error: unknown) => console.error('FAILED:', error))
  .finally(() => console.table(recorder.drain().map(({ provider, attempt, status, errorCode, httpStatus, durationMs }) => ({ provider, attempt, status, errorCode, httpStatus, durationMs }))));
