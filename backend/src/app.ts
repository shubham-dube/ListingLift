import { randomUUID } from 'node:crypto';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Config } from './config/env';
import type { Container } from './container';
import { registerErrorHandling } from './api/plugins/error-handler';
import { productsRoutes } from './api/routes/products.routes';
import { runsRoutes } from './api/routes/runs.routes';
import { systemRoutes } from './api/routes/system.routes';

export function loggerOptions(config: Config) {
  return {
    level: config.LOG_LEVEL,
    redact: ['req.headers.authorization', 'req.headers.cookie', '*.apiKey', '*.api_key'],
    ...(config.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty', options: { singleLine: true } } } : {}),
  };
}

/** Builds the HTTP app around an already-built container (no listen; tests use inject). */
export async function buildApp(container: Container, logger?: FastifyInstance['log']): Promise<FastifyInstance> {
  const { config } = container;
  const app = Fastify({
    ...(logger ? { loggerInstance: logger } : { logger: config.NODE_ENV === 'test' ? false : loggerOptions(config) }),
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 16 * 1024,
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, {
    origin: config.CORS_ORIGINS.includes('*') ? true : config.CORS_ORIGINS,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['content-type', 'idempotency-key', 'x-request-id'],
    exposedHeaders: ['x-request-id', 'ratelimit-limit', 'ratelimit-remaining', 'ratelimit-reset', 'retry-after'],
    maxAge: 600,
  });
  await app.register(rateLimit, { max: config.RATE_LIMIT_PER_MINUTE, timeWindow: '1 minute', enableDraftSpec: true });

  registerErrorHandling(app);
  await app.register(systemRoutes(container));
  await app.register(runsRoutes(container));
  await app.register(productsRoutes(container));
  return app;
}
