import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { CreateRunBodySchema, ErrorEnvelopeSchema, IdParamSchema, RunSchema, type MarketplaceCode } from '@listinglift/shared';
import type { Container } from '../../container';

const IdempotencyHeaders = z.object({ 'idempotency-key': z.string().min(8).max(128).optional() });
const errors = { 400: ErrorEnvelopeSchema, 404: ErrorEnvelopeSchema, 429: ErrorEnvelopeSchema };

export const runsRoutes =
  (c: Container): FastifyPluginAsyncZod =>
  async (app) => {
    const runLimit = { max: c.config.RATE_LIMIT_RUNS_PER_MINUTE, timeWindow: '1 minute' };

    app.post(
      '/v1/runs',
      {
        config: { rateLimit: runLimit },
        schema: { body: CreateRunBodySchema, headers: IdempotencyHeaders, response: { 200: RunSchema, 202: RunSchema, ...errors } },
      },
      async (request, reply) => {
        const { run, created } = await c.runService.create({
          input: request.body.input,
          marketplace: request.body.marketplace as MarketplaceCode | undefined,
          forceRefresh: request.body.forceRefresh,
          idempotencyKey: request.headers['idempotency-key'],
        });
        return reply.status(created ? 202 : 200).send(run);
      },
    );

    app.get(
      '/v1/runs/:id',
      { schema: { params: IdParamSchema, response: { 200: RunSchema, ...errors } } },
      async (request) => c.runService.getRun(request.params.id, true),
    );

    app.post(
      '/v1/runs/:id/retry',
      {
        config: { rateLimit: runLimit },
        schema: { params: IdParamSchema, headers: IdempotencyHeaders, response: { 200: RunSchema, 202: RunSchema, ...errors } },
      },
      async (request, reply) => {
        const { run, created } = await c.runService.retry(request.params.id, request.headers['idempotency-key']);
        return reply.status(created ? 202 : 200).send(run);
      },
    );
  };
