import { sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { DEFAULT_MARKETPLACE, LISTING_LIMITS, MARKETPLACES, MARKETPLACE_CODES, MetaSchema } from '@listinglift/shared';
import type { Container } from '../../container';
import { PROMPT_VERSION } from '../../modules/optimizer';

export const systemRoutes =
  (c: Container): FastifyPluginAsyncZod =>
  async (app) => {
    app.get('/health', { config: { rateLimit: false }, schema: { response: { 200: z.object({ status: z.literal('ok') }) } } }, async () => ({
      status: 'ok' as const,
    }));

    app.get(
      '/ready',
      { config: { rateLimit: false }, schema: { response: { 200: z.object({ status: z.string() }), 503: z.object({ status: z.string() }) } } },
      async (request, reply) => {
        try {
          await c.dbHandle.db.execute(sql`select 1`);
          return { status: 'ready' };
        } catch (error) {
          request.log.error({ err: error }, 'readiness check failed');
          return reply.status(503).send({ status: 'database unavailable' });
        }
      },
    );

    app.get('/v1/meta', { schema: { response: { 200: MetaSchema } } }, async () => ({
      marketplaces: MARKETPLACE_CODES.map((code) => ({ code, label: MARKETPLACES[code].label, domain: MARKETPLACES[code].domain })),
      defaultMarketplace: DEFAULT_MARKETPLACE,
      llm: { provider: c.config.LLM_PROVIDER, model: c.config.LLM_MODEL, promptVersion: PROMPT_VERSION },
      listingSources: c.config.LISTING_SOURCES,
      snapshotTtlMinutes: c.config.SNAPSHOT_TTL_MINUTES,
      limits: { ...LISTING_LIMITS },
    }));
  };
