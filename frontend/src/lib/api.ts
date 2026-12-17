import {
  ErrorEnvelopeSchema,
  ERROR_HINTS,
  type CreateRunBody,
  type ErrorCode,
  type MetaDto,
  type ProductDetailDto,
  type ProductPageDto,
  type RunDto,
  type RunPageDto,
} from '@listinglift/shared';

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8080'
).replace(/\/+$/, '');

/** Error thrown for any non-2xx response; carries the backend's stable error code. */
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | 'NETWORK',
    message: string,
    readonly status: number,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get hint(): string {
    return this.code === 'NETWORK'
      ? 'Could not reach the ListingLift API. Is the backend running?'
      : ERROR_HINTS[this.code];
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: { accept: 'application/json', ...init?.headers },
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('NETWORK', 'Network error', 0);
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = ErrorEnvelopeSchema.safeParse(body);
    if (parsed.success) {
      const { code, message, requestId } = parsed.data.error;
      throw new ApiError(code, message, res.status, requestId);
    }
    throw new ApiError('INTERNAL', `Request failed (${res.status})`, res.status);
  }
  return body as T;
}

const qs = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') search.set(k, String(v));
  }
  const s = search.toString();
  return s ? `?${s}` : '';
};

export const api = {
  meta: () => request<MetaDto>('/v1/meta'),
  createRun: (body: CreateRunBody, idempotencyKey: string) =>
    request<RunDto>('/v1/runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
      body: JSON.stringify(body),
    }),
  getRun: (id: string) => request<RunDto>(`/v1/runs/${id}`),
  retryRun: (id: string) => request<RunDto>(`/v1/runs/${id}/retry`, { method: 'POST' }),
  listProducts: (p: { query?: string; cursor?: string; limit?: number }) =>
    request<ProductPageDto>(`/v1/products${qs(p)}`),
  getProduct: (id: string) => request<ProductDetailDto>(`/v1/products/${id}`),
  listProductRuns: (id: string, p: { cursor?: string; limit?: number }) =>
    request<RunPageDto>(`/v1/products/${id}/runs${qs(p)}`),
};
