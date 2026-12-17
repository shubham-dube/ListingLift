import type { FastifyError, FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError } from 'fastify-type-provider-zod';
import type { ErrorEnvelope } from '@listinglift/shared';
import { isAppError } from '../../lib/errors';

/** Maps every error to the shared envelope (architecture §7). Never leaks internals. */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    const requestId = request.id;
    const send = (status: number, body: ErrorEnvelope['error']) => reply.status(status).send({ error: { ...body, requestId } });

    if (hasZodFastifySchemaValidationErrors(error)) {
      return send(400, {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: error.validation.map((v) => ({ path: v.instancePath, message: v.message })),
      });
    }
    if (isAppError(error)) {
      if (error.status >= 500) request.log.error({ err: error }, error.message);
      return send(error.status, { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) });
    }
    if (error.statusCode === 429) {
      return send(429, { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' });
    }
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      return send(error.statusCode, { code: 'VALIDATION_ERROR', message: error.message });
    }
    if (isResponseSerializationError(error)) {
      request.log.error({ err: error, issues: error.cause.issues }, 'response failed schema validation');
    } else {
      request.log.error({ err: error }, 'unhandled error');
    }
    return send(500, { code: 'INTERNAL', message: 'Something went wrong on our side.' });
  });

  app.setNotFoundHandler((request, reply) =>
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: `Route ${request.method} ${request.url} not found`, requestId: request.id } }),
  );
}
