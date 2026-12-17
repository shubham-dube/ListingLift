/**
 * Renders the exact prompts the optimizer sends into docs/PROMPTS.md, so the
 * documentation can never drift from the code (a unit test checks it is current).
 *
 *   pnpm --filter @listinglift/backend docs:prompts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { interpretPage } from '../src/modules/listing-source/html-listing-source';
import {
  buildRepairPrompt,
  buildSystemPrompt,
  buildUserPrompt,
  PROMPT_VERSION,
} from '../src/modules/optimizer/prompts/v1';

const root = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));

export function renderPromptsDoc(): string {
  const listing = interpretPage(
    readFileSync(root('backend/test/fixtures/amazon/live-B0D1XD1ZV3.html'), 'utf8'),
    200,
    'B0D1XD1ZV3',
  );
  const user = buildUserPrompt({
    marketplace: 'US',
    title: listing.title,
    bullets: listing.bullets,
    description: listing.description,
    brand: listing.brand,
    categoryPath: listing.categoryPath,
  });
  const repair = buildRepairPrompt({ title: '…previous JSON output…' }, [
    { field: 'title', message: 'Title is 214 characters; the limit is 200.' },
    { field: 'bullets', message: 'Bullet 3 contains a prohibited claim: "guaranteed".' },
  ]);
  const fence = (s: string) => '````text\n' + s + '\n````';
  return `# Prompts (\`${PROMPT_VERSION}\`)

> Generated from \`backend/src/modules/optimizer/prompts/v1.ts\` by \`pnpm --filter @listinglift/backend docs:prompts\`. Do not edit by hand: a unit test fails when this file is out of date.
> Why the prompts are built this way: README "Prompt engineering" and \`docs/design/04-optimizer.md\`.

Every run stores \`promptVersion\`, so any output can be traced to the exact prompt that produced it. A prompt change means a new version file, not an edit to \`v1.ts\`.

## 1. System prompt
Identical for every request, which keeps it cache-friendly. The "Amazon rules" section is generated from \`validator/rules.ts\`, the same table the validator checks output against.

${fence(buildSystemPrompt())}

## 2. User prompt
Only request data goes here. This example uses the real Amazon page for ASIN B0D1XD1ZV3 (AirPods Pro 2) saved under \`backend/test/fixtures/amazon/\`.

${fence(user)}

## 3. Output contract
The provider is given a JSON schema (Anthropic \`output_config.format\`, Gemini \`responseJsonSchema\`) derived from the Zod schema in \`packages/shared/src/listing.ts\`: \`title\`, 5 \`bullets\`, \`description\`, 3–5 \`keywords\` (\`term\`, \`rationale\`), \`rationale\` per field and \`changeSummary\`. The response is then strictly parsed with Zod and checked by the Amazon rule validator.

## 4. Repair prompt (sent at most once)
Sent as a follow-up turn only when the first answer breaks a rule. The problems are listed exactly as the validator reported them. Example:

${fence(repair)}
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(root('docs/PROMPTS.md'), renderPromptsDoc());
  console.log('docs/PROMPTS.md written');
}
