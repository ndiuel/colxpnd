import { ApiError } from '@/lib/errors';

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

function normalizeIp(raw: string | null): string {
  let value = (raw || '').trim();
  if (!value) return '';
  if (value.startsWith('[')) {
    const end = value.indexOf(']');
    if (end > 0) value = value.slice(1, end);
  } else if (value.includes(':') && value.indexOf(':') === value.lastIndexOf(':')) {
    // ipv4:port
    value = value.slice(0, value.lastIndexOf(':'));
  }
  return value.slice(0, 64);
}

/**
 * Resolve the client IP from proxy headers. Prefer the right-most
 * X-Forwarded-For entry (appended by the edge proxy) so a client-supplied
 * left-most value cannot bypass rate limits; fall back to X-Real-IP.
 */
export function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const entries = forwarded
      .split(',')
      .map((part) => normalizeIp(part))
      .filter(Boolean);
    if (entries.length > 0) return entries[entries.length - 1];
  }
  const realIp = normalizeIp(request.headers.get('x-real-ip'));
  if (realIp) return realIp;
  return 'unknown';
}

/** Single-instance in-memory fixed-window limiter. Suitable for one Railway replica. */
export function rateLimit(request: Request, scope: string, options: RateLimitOptions): void {
  const now = Date.now();
  if (now - lastSweep > 60_000) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
    lastSweep = now;
  }
  if (buckets.size > 50_000) buckets.clear();
  const key = `${scope}:${clientKey(request)}`;
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + options.windowMs });
    return;
  }
  existing.count += 1;
  if (existing.count > options.limit) {
    const retryAfter = Math.ceil((existing.resetAt - now) / 1000);
    throw new ApiError(429, 'rate_limited', `Too many requests. Try again in ${retryAfter} seconds.`, {
      retryAfter,
    });
  }
}

// clientKey is exported above; no separate definition needed.
