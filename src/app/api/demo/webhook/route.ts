import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { apiHandler } from '@/lib/api';
import { getDb } from '@/lib/db/client';
import { appSettings } from '@/lib/db/schema';
import { rateLimit } from '@/lib/rate-limit';
import { signWebhookPayload } from '@/lib/services/webhooks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Demo receiver for COLXPND webhooks. It verifies the HMAC signature exactly as
 * a real merchant backend should, rejects stale timestamps, and acknowledges
 * valid events with 200. Real merchants would enqueue fulfilment work here.
 */
export const POST = apiHandler(async (request) => {
  rateLimit(request, 'demo-webhook', { limit: 120, windowMs: 60_000 });
  const url = new URL(request.url);
  const merchantId = url.searchParams.get('merchant') || 'mer_demo';
  if (!/^mer_[A-Za-z0-9]+$/.test(merchantId)) return new Response('invalid merchant', { status: 400 });
  const row = getDb()
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, `demo_webhook_secret:${merchantId}`))
    .get();
  if (!row) return new Response('webhook not configured', { status: 404 });

  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > 256_000) {
    return new Response('payload too large', { status: 413 });
  }
  const payload = await request.text();
  if (Buffer.byteLength(payload, 'utf8') > 256_000) {
    return new Response('payload too large', { status: 413 });
  }
  const signatureHeader = request.headers.get('x-colxpnd-signature') || '';
  const parts = Object.fromEntries(
    signatureHeader.split(',').map((part) => {
      const [k, ...rest] = part.trim().split('=');
      return [k, rest.join('=')];
    }),
  );
  const timestamp = Number(parts.t || request.headers.get('x-colxpnd-timestamp') || 0);
  const signature = parts.v1 || '';
  if (!timestamp || !signature) return new Response('missing signature', { status: 401 });
  if (Math.abs(Math.floor(Date.now() / 1000) - timestamp) > 300) {
    return new Response('stale webhook timestamp', { status: 401 });
  }
  const expected = signWebhookPayload(row.value, timestamp, payload);
  const a = Buffer.from(signature, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return new Response('invalid signature', { status: 401 });
  }
  let event: { id?: unknown; type?: unknown; data?: { orderId?: unknown; txHash?: unknown } };
  try {
    event = JSON.parse(payload);
  } catch {
    return new Response('invalid payload', { status: 400 });
  }
  console.log(`[colxpnd:demo-webhook] verified ${String(event.type)} for ${String(event.data?.orderId)} tx=${String(event.data?.txHash)}`);
  return Response.json({ received: true, eventId: event.id });
});
