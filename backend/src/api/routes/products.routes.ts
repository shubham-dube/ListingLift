import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  ErrorEnvelopeSchema,
  IdParamSchema,
  PaginationQuerySchema,
  ProductDetailSchema,
  ProductListQuerySchema,
  ProductPageSchema,
  RunPageSchema,
} from '@listinglift/shared';
import type { Container } from '../../container';

const errors = { 400: ErrorEnvelopeSchema, 404: ErrorEnvelopeSchema };

export const productsRoutes =
  (c: Container): FastifyPluginAsyncZod =>
  async (app) => {
    app.get(
      '/v1/products',
      { schema: { querystring: ProductListQuerySchema, response: { 200: ProductPageSchema, ...errors } } },
      async (request) => c.historyService.listProducts(request.query),
    );

    app.get(
      '/v1/products/:id',
      { schema: { params: IdParamSchema, response: { 200: ProductDetailSchema, ...errors } } },
      async (request) => c.historyService.getProduct(request.params.id),
    );

    app.get(
      '/v1/products/:id/runs',
      { schema: { params: IdParamSchema, querystring: PaginationQuerySchema, response: { 200: RunPageSchema, ...errors } } },
      async (request) => c.historyService.listRuns(request.params.id, request.query),
    );
  };
