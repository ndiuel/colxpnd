import { errorResponse } from '@/lib/errors';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key, Idempotency-Key',
  'Access-Control-Max-Age': '86400',
};

export function corsOptions(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export function withCors(res: Response): Response {
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    res.headers.set(key, value);
  }
  return res;
}

type Handler<C> = (request: Request, context: C) => Promise<Response> | Response;

export function apiHandler<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (request: Request, context: C) => {
    try {
      return await handler(request, context);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function publicApiHandler<C = unknown>(handler: Handler<C>): Handler<C> {
  const wrapped = apiHandler(handler);
  return async (request: Request, context: C) => withCors(await wrapped(request, context));
}
