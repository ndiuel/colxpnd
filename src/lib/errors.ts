export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorResponse(err: unknown): Response {
  if (err instanceof ApiError) {
    return Response.json(
      { error: { code: err.code, message: err.message, details: err.details ?? null } },
      { status: err.status },
    );
  }
  console.error('[colxpnd] unhandled error:', err);
  const message =
    process.env.NODE_ENV === 'production'
      ? 'An unexpected error occurred.'
      : err instanceof Error
        ? err.message
        : 'An unexpected error occurred.';
  return Response.json({ error: { code: 'internal_error', message } }, { status: 500 });
}

export function jsonOk(data: unknown, init?: ResponseInit): Response {
  return Response.json(data, init);
}
