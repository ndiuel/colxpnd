import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { idempotencyKeys } from '@/lib/db/schema';
import { ApiError } from '@/lib/errors';

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

export interface IdempotentResult<T> {
  status: number;
  body: T;
  replayed: boolean;
}

/**
 * Executes `handler` once per (merchant, scope, key). Replays the stored
 * response for identical retries and rejects key reuse with different input.
 */
export async function withIdempotency<T>(params: {
  merchantId: string;
  scope: string;
  key: string | null | undefined;
  request: unknown;
  required?: boolean;
  handler: () => Promise<{ status: number; body: T; resourceId?: string }>;
}): Promise<IdempotentResult<T>> {
  const { merchantId, scope, required, handler } = params;
  const key = params.key?.trim();
  if (!key) {
    if (required) {
      throw new ApiError(400, 'idempotency_key_required', 'Provide an Idempotency-Key header for this request.');
    }
    const result = await handler();
    return { ...result, replayed: false };
  }
  if (key.length < 8 || key.length > 128) {
    throw new ApiError(400, 'invalid_idempotency_key', 'Idempotency-Key must be between 8 and 128 characters.');
  }

  const db = getDb();
  const requestHash = crypto.createHash('sha256').update(stableStringify(params.request)).digest('hex');
  let existing = db
    .select()
    .from(idempotencyKeys)
    .where(and(eq(idempotencyKeys.merchantId, merchantId), eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)))
    .get();

  if (existing && existing.expiresAt <= Date.now()) {
    // Expired keys can be reused; also reclaim keys left in_progress by a
    // crashed process once their TTL has elapsed.
    db.delete(idempotencyKeys).where(eq(idempotencyKeys.id, existing.id)).run();
    existing = undefined;
  }

  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new ApiError(409, 'idempotency_conflict', 'This Idempotency-Key was already used with a different request body.');
    }
    if (existing.status === 'completed' && existing.responseBody && existing.statusCode) {
      return {
        status: existing.statusCode,
        body: JSON.parse(existing.responseBody) as T,
        replayed: true,
      };
    }
    throw new ApiError(409, 'idempotency_in_progress', 'A request with this Idempotency-Key is already in progress.');
  }

  const now = Date.now();
  const rowId = `idem_${crypto.randomBytes(10).toString('hex')}`;
  try {
    db.insert(idempotencyKeys)
      .values({
        id: rowId,
        merchantId,
        scope,
        key,
        requestHash,
        status: 'in_progress',
        createdAt: now,
        expiresAt: now + IDEMPOTENCY_TTL_MS,
      })
      .run();
  } catch {
    throw new ApiError(409, 'idempotency_in_progress', 'A request with this Idempotency-Key is already in progress.');
  }

  try {
    const result = await handler();
    db.update(idempotencyKeys)
      .set({
        status: 'completed',
        statusCode: result.status,
        responseBody: JSON.stringify(result.body),
        resourceId: result.resourceId ?? null,
      })
      .where(eq(idempotencyKeys.id, rowId))
      .run();
    return { ...result, replayed: false };
  } catch (err) {
    // Failed requests do not consume the key so clients can correct and retry.
    db.delete(idempotencyKeys).where(eq(idempotencyKeys.id, rowId)).run();
    throw err;
  }
}
