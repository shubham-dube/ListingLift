import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env';

describe('loadConfig', () => {
  it('treats blank values copied from .env.example as unset', () => {
    const config = loadConfig({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgres://postgres@localhost:5432/listinglift',
      DATABASE_MIGRATION_URL: '',
      LLM_MODEL: '',
      ANTHROPIC_API_KEY: 'sk-test',
      GEMINI_API_KEY: '',
      SCRAPER_API_KEY: '',
    });
    expect(config.DATABASE_MIGRATION_URL).toBeUndefined();
    expect(config.LLM_MODEL).toBe('claude-opus-5-5');
  });

  it('still requires the provider key outside tests', () => {
    expect(() =>
      loadConfig({ NODE_ENV: 'development', DATABASE_URL: 'postgres://x@localhost/db', ANTHROPIC_API_KEY: '' }),
    ).toThrow(/ANTHROPIC_API_KEY/);
  });
});
