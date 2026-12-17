import { z } from 'zod';

const csv = z
  .string()
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(8080),
    HOST: z.string().default('0.0.0.0'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    TRUST_PROXY: bool.default(true),

    DATABASE_URL: z.string().url(),
    DATABASE_MIGRATION_URL: z.string().url().optional(),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
    DATABASE_SSL: bool.default(false),

    CORS_ORIGINS: csv.default(['http://localhost:3000']),
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(120),
    RATE_LIMIT_RUNS_PER_MINUTE: z.coerce.number().int().min(1).default(10),

    LLM_PROVIDER: z.enum(['anthropic', 'gemini']).default('anthropic'),
    LLM_MODEL: z.string().optional(),
    LLM_EFFORT: z.enum(['low', 'medium', 'high']).default('medium'),
    LLM_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(1000).max(64000).default(16000),
    LLM_TIMEOUT_MS: z.coerce.number().int().min(5000).default(120_000),
    ANTHROPIC_API_KEY: z.string().optional(),
    GEMINI_API_KEY: z.string().optional(),

    LISTING_SOURCES: csv
      .pipe(z.array(z.enum(['direct_html', 'scraper_html'])).min(1))
      .default(['direct_html']),
    SCRAPER_API_KEY: z.string().optional(),
    SCRAPER_API_BASE_URL: z.string().url().default('https://api.scraperapi.com/'),
    SCRAPER_COST_PER_REQUEST_USD: z.coerce.number().min(0).default(0),
    SCRAPER_RENDER_JS: bool.default(false),
    FETCH_TIMEOUT_MS: z.coerce.number().int().min(1000).default(15_000),
    SNAPSHOT_TTL_MINUTES: z.coerce.number().int().min(0).default(360),

    RUN_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(8),
    RUN_STALE_AFTER_SECONDS: z.coerce.number().int().min(60).default(300),
    REAPER_INTERVAL_SECONDS: z.coerce.number().int().min(5).default(60),
  })
  .superRefine((env, ctx) => {
    if (env.LLM_PROVIDER === 'anthropic' && !env.ANTHROPIC_API_KEY && env.NODE_ENV !== 'test') {
      ctx.addIssue({ code: 'custom', path: ['ANTHROPIC_API_KEY'], message: 'required when LLM_PROVIDER=anthropic' });
    }
    if (env.LLM_PROVIDER === 'gemini' && !env.GEMINI_API_KEY && env.NODE_ENV !== 'test') {
      ctx.addIssue({ code: 'custom', path: ['GEMINI_API_KEY'], message: 'required when LLM_PROVIDER=gemini' });
    }
    if (env.LISTING_SOURCES.includes('scraper_html') && !env.SCRAPER_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['SCRAPER_API_KEY'], message: 'required when LISTING_SOURCES includes scraper_html' });
    }
  });

const DEFAULT_MODELS = { anthropic: 'claude-opus-5-5', gemini: 'gemini-2.5-pro' } as const;

export type Env = z.infer<typeof EnvSchema>;
export type Config = Readonly<Env & { LLM_MODEL: string }>;

/** `KEY=` lines (as in .env.example) mean "unset", not "empty string". */
function dropBlank(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ''));
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(dropBlank(source));
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.') || '(env)'}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  const env = parsed.data;
  return Object.freeze({ ...env, LLM_MODEL: env.LLM_MODEL ?? DEFAULT_MODELS[env.LLM_PROVIDER] });
}
