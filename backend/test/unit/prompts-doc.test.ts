import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderPromptsDoc } from '../../scripts/print-prompts';

describe('docs/PROMPTS.md', () => {
  it('matches the prompts the code actually sends', () => {
    const doc = readFileSync(fileURLToPath(new URL('../../../docs/PROMPTS.md', import.meta.url)), 'utf8');
    expect(doc, 'Run: pnpm --filter @listinglift/backend docs:prompts').toBe(renderPromptsDoc());
  });
});
