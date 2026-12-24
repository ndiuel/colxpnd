import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { and, desc, eq } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db/client';
import {
  paymentIntents,
  webhookDeliveries,
  webhookEndpoints,
  type Merchant,
  type PaymentIntent,
  type WebhookDelivery,
  type WebhookEndpoint,
} from '@/lib/db/schema';
import { ApiError } from '@/lib/errors';
import { formatUnits } from '@/lib/amount';

export interface PaymentEventPayload {
  id: string;
  type: 'payment.paid' | 'payment.failed';
  createdAt: string;
  data: {
    paymentIntentId: string;
    orderId: string;
    merchantId: string;
    status: PaymentIntent['status'];
    amount: string;
    amountRaw: string;
    currency: string;
    customerWallet: string | null;
    txHash: string | null;
    paidAt: string | null;
  };
}

export function generateWebhookSecret(): string {
  return `whsec_${crypto.randomBytes(24).toString('hex')}`;
}

function requirePublicWebhookTarget(): void {
  throw new ApiError(
    400,
    'invalid_webhook_url',
    'Webhook URL must be a public HTTPS endpoint (localhost is allowed only in local development).',
  );
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // unspecified, private, loopback
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // link-local / cloud metadata 169.254.169.254
  if (a === 172 && b >= 16 && b <= 31) return true; // private 172.16.0.0/12
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF protocol / TEST-NET-1
  if (a === 192 && b === 88 && c === 99) return true; // 6to4 relay anycast
  if (a === 192 && b === 168) return true; // private 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast, reserved, broadcast
  return false;
}

function ipv4FromGroups(hi: number, lo: number): string {
  return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
}

function parseIpv6Groups(input: string): number[] | null {
  let addr = input.toLowerCase();
  const zone = addr.indexOf('%');
  if (zone !== -1) addr = addr.slice(0, zone);
  const lastColon = addr.lastIndexOf(':');
  const tail = addr.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = tail.split('.').map(Number);
    if (v4.length !== 4 || v4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    addr = `${addr.slice(0, lastColon + 1)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tailGroups = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tailGroups.length;
  if (halves.length === 1 && head.length !== 8) return null;
  if (missing < 0) return null;
  const filled = halves.length === 2 ? [...head, ...Array<string>(missing).fill('0'), ...tailGroups] : head;
  if (filled.length !== 8) return null;
  const groups = filled.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  if (groups.some((n) => Number.isNaN(n))) return null;
  return groups;
}

function isPrivateIpv6(ip: string): boolean {
  const g = parseIpv6Groups(ip);
  if (!g) return true;
  const allZeroPrefix = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0;
  // :: and ::1
  if (allZeroPrefix && g[4] === 0 && g[5] === 0 && g[6] === 0 && (g[7] === 0 || g[7] === 1)) return true;
  // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::/96)
  if ((allZeroPrefix && g[4] === 0 && (g[5] === 0xffff || g[5] === 0))) {
    return isPrivateIpv4(ipv4FromGroups(g[6], g[7]));
  }
  // NAT64 (64:ff9b::/96 and 64:ff9b:1::/48)
  if (g[0] === 0x0064 && g[1] === 0xff9b) {
    if (g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) return isPrivateIpv4(ipv4FromGroups(g[6], g[7]));
    return true;
  }
  // 6to4 (2002::/16) embeds an IPv4 address in groups 1..2
  if (g[0] === 0x2002) return isPrivateIpv4(ipv4FromGroups(g[1], g[2]));
  // Teredo (2001:0::/32)
  if (g[0] === 0x2001 && g[1] === 0x0000) return true;
  // Documentation (2001:db8::/32)
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true;
  // Unique local (fc00::/7), link-local (fe80::/10), site-local (fec0::/10)
  if ((g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return true;
  // Multicast (ff00::/8) and discard-only (100::/64)
  if ((g[0] & 0xff00) === 0xff00) return true;
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true;
  return false;
}

export function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return true;
}

/**
 * Validate a merchant webhook URL and block SSRF targets.
 *
 * - HTTPS is required; plain HTTP is allowed only for localhost outside production.
 * - Credentials in the URL are rejected.
 * - Loopback, private, link-local, multicast, documentation and IPv4-embedded
 *   (mapped/NAT64/6to4) addresses are rejected, including via DNS resolution.
 */
function isLocalhostHostname(bareHost: string): boolean {
  return (
    bareHost === 'localhost' ||
    bareHost.endsWith('.localhost') ||
    bareHost === '127.0.0.1' ||
    bareHost === '::1' ||
    bareHost === '::ffff:7f00:1'
  );
}

function stripIpv6Brackets(host: string): string {
  return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

/**
 * Connect-time DNS lookup that re-validates every resolved address before a
 * socket is opened. This closes the DNS-rebinding window between URL
 * validation and the actual outbound connection.
 */
function safeWebhookLookup(
  hostname: string,
  options: { all?: boolean; family?: number } | undefined,
  callback: (err: NodeJS.ErrnoException | null, address?: string | Array<{ address: string; family: number }>, family?: number) => void,
): void {
  const bareHost = stripIpv6Brackets(hostname.toLowerCase());
  const allowLocal = getConfig().nodeEnv !== 'production' && isLocalhostHostname(bareHost);
  dns.lookup(hostname, { all: true, verbatim: true }).then(
    (results) => {
      if (!results.length || (!allowLocal && results.some((entry) => isPrivateIp(entry.address)))) {
        const err = new Error('Webhook hostname resolves to a non-public address.') as NodeJS.ErrnoException;
        err.code = 'ESSRFBLOCKED';
        callback(err);
        return;
      }
      if (options?.all) {
        callback(null, results.map((entry) => ({ address: entry.address, family: entry.family })));
      } else {
        callback(null, results[0].address, results[0].family);
      }
    },
    (err) => callback(err as NodeJS.ErrnoException),
  );
}

function postWebhookPayload(
  target: URL,
  headers: Record<string, string>,
  payload: string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const transport = target.protocol === 'https:' ? https : http;
    const requestHeaders: Record<string, string> = {
      ...headers,
      'content-length': String(Buffer.byteLength(payload, 'utf8')),
    };
    const req = transport.request(
      {
        protocol: target.protocol,
        hostname: stripIpv6Brackets(target.hostname),
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: `${target.pathname}${target.search}`,
        method: 'POST',
        headers: requestHeaders,
        lookup: safeWebhookLookup as never,
        agent: false,
        timeout: 5_000,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        res.resume();
        res.on('end', () => resolve(status));
        res.on('error', reject);
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error('Webhook request timed out.'));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

export async function validateWebhookUrl(url: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ApiError(400, 'invalid_webhook_url', 'Webhook URL is not valid.');
  }
  if (parsed.username || parsed.password) {
    throw new ApiError(400, 'invalid_webhook_url', 'Webhook URL must not contain credentials.');
  }
  const host = parsed.hostname.toLowerCase();
  const bareHost = stripIpv6Brackets(host);
  const allowLocalDevelopment = getConfig().nodeEnv !== 'production';
  const isLocalhost = isLocalhostHostname(bareHost);

  if (parsed.protocol !== 'https:') {
    if (!(parsed.protocol === 'http:' && allowLocalDevelopment && isLocalhost)) {
      throw new ApiError(
        400,
        'invalid_webhook_url',
        'Webhook URL must use HTTPS (http://localhost is allowed in local development).',
      );
    }
  }
  // Local development demo receiver.
  if (allowLocalDevelopment && isLocalhost) return parsed;

  if (
    bareHost === 'localhost' ||
    bareHost.endsWith('.localhost') ||
    bareHost.endsWith('.local') ||
    bareHost.endsWith('.internal') ||
    bareHost.endsWith('.home.arpa')
  ) {
    requirePublicWebhookTarget();
  }

  if (net.isIP(bareHost)) {
    if (isPrivateIp(bareHost)) requirePublicWebhookTarget();
    return parsed;
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dns.lookup(bareHost, { all: true, verbatim: true });
  } catch {
    throw new ApiError(400, 'invalid_webhook_url', 'Webhook URL hostname could not be resolved.');
  }
  if (addresses.length === 0 || addresses.some((entry) => isPrivateIp(entry.address))) {
    requirePublicWebhookTarget();
  }
  return parsed;
}

export async function createWebhookEndpoint(
  merchantId: string,
  input: { url: string; description?: string; secret?: string },
): Promise<{ endpoint: Omit<WebhookEndpoint, 'secret'> & { secret: string }; secret: string }> {
  const parsed = await validateWebhookUrl(input.url);
  const existing = getDb()
    .select()
    .from(webhookEndpoints)
    .where(and(eq(webhookEndpoints.merchantId, merchantId), eq(webhookEndpoints.url, parsed.toString())))
    .get();
  if (existing) {
    throw new ApiError(409, 'webhook_exists', 'A webhook endpoint with this URL already exists.');
  }
  const now = Date.now();
  const secret = input.secret || generateWebhookSecret();
  const endpoint: WebhookEndpoint = {
    id: `wh_${crypto.randomBytes(10).toString('hex')}`,
    merchantId,
    url: parsed.toString(),
    secret,
    description: input.description ?? null,
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  getDb().insert(webhookEndpoints).values(endpoint).run();
  return { endpoint, secret };
}

export function listWebhookEndpoints(merchantId: string) {
  const rows = getDb()
    .select()
    .from(webhookEndpoints)
    .where(eq(webhookEndpoints.merchantId, merchantId))
    .orderBy(desc(webhookEndpoints.createdAt))
    .all();
  return rows.map(({ secret: _secret, ...rest }) => ({
    ...rest,
    secretPreview: `••••${_secret.slice(-4)}`,
  }));
}

export function deleteWebhookEndpoint(merchantId: string, endpointId: string): void {
  const endpoint = getDb()
    .select()
    .from(webhookEndpoints)
    .where(and(eq(webhookEndpoints.id, endpointId), eq(webhookEndpoints.merchantId, merchantId)))
    .get();
  if (!endpoint) throw new ApiError(404, 'webhook_not_found', 'Webhook endpoint not found.');
  getDb().delete(webhookDeliveries).where(eq(webhookDeliveries.endpointId, endpointId)).run();
  getDb().delete(webhookEndpoints).where(eq(webhookEndpoints.id, endpointId)).run();
}

export function listWebhookDeliveries(merchantId: string, limit = 50) {
  return getDb()
    .select()
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.merchantId, merchantId))
    .orderBy(desc(webhookDeliveries.createdAt))
    .limit(Math.min(limit, 200))
    .all();
}

export function buildPaymentEventPayload(
  intent: PaymentIntent,
  merchant: Merchant,
  type: 'payment.paid' | 'payment.failed',
): PaymentEventPayload {
  return {
    id: `evt_${intent.id}_${type.replace('.', '_')}`,
    type,
    createdAt: new Date().toISOString(),
    data: {
      paymentIntentId: intent.id,
      orderId: intent.orderRef,
      merchantId: merchant.id,
      status: intent.status,
      amount: formatUnits(BigInt(intent.amountRaw), 7, 7),
      amountRaw: intent.amountRaw,
      currency: intent.currency,
      customerWallet: intent.customerWallet,
      txHash: intent.txHash,
      paidAt: intent.paidAt ? new Date(intent.paidAt).toISOString() : null,
    },
  };
}

export function signWebhookPayload(secret: string, timestampSeconds: number, payload: string): string {
  return crypto.createHmac('sha256', secret).update(`${timestampSeconds}.${payload}`).digest('hex');
}

async function attemptDelivery(delivery: WebhookDelivery, endpoint: WebhookEndpoint): Promise<WebhookDelivery> {
  const db = getDb();
  const now = Date.now();
  const timestamp = Math.floor(now / 1000);
  const secret = endpoint.secret || getConfig().webhookSigningSecret;
  const signature = signWebhookPayload(secret, timestamp, delivery.payload);
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'user-agent': 'COLXPND-Webhooks/1.0',
    'x-colxpnd-event-id': delivery.eventId,
    'x-colxpnd-event-type': delivery.eventType,
    'x-colxpnd-timestamp': String(timestamp),
    'x-colxpnd-signature': `t=${timestamp},v1=${signature}`,
  };

  let statusCode: number | null = null;
  let error: string | null = null;
  let status: 'delivered' | 'failed' = 'failed';
  try {
    // Re-validate immediately before delivery and pin DNS at connect time
    // (defends against DNS rebinding and any endpoints persisted before URL
    // hardening). Redirects are never followed: a 3xx is treated as a failed
    // delivery, so a public URL cannot bounce the request to an internal target.
    const target = await validateWebhookUrl(endpoint.url);
    const resStatus = await postWebhookPayload(target, headers, delivery.payload);
    statusCode = resStatus;
    if (resStatus >= 200 && resStatus < 300) {
      status = 'delivered';
    } else {
      error = `Endpoint responded with HTTP ${resStatus}`;
    }
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message || (err as NodeJS.ErrnoException).code || err.name || 'Network error'
        : 'Network error';
    error = message;
  }

  const updated: WebhookDelivery = {
    ...delivery,
    status,
    attempts: delivery.attempts + 1,
    lastStatusCode: statusCode,
    lastError: error,
    deliveredAt: status === 'delivered' ? Date.now() : delivery.deliveredAt,
  };
  db.update(webhookDeliveries)
    .set({
      status: updated.status,
      attempts: updated.attempts,
      lastStatusCode: updated.lastStatusCode,
      lastError: updated.lastError,
      deliveredAt: updated.deliveredAt,
    })
    .where(eq(webhookDeliveries.id, delivery.id))
    .run();
  return updated;
}

/** Create delivery records for each active endpoint and attempt them once. */
export async function emitPaymentEvent(
  intent: PaymentIntent,
  merchant: Merchant,
  type: 'payment.paid' | 'payment.failed',
): Promise<WebhookDelivery[]> {
  const db = getDb();
  const endpoints = db
    .select()
    .from(webhookEndpoints)
    .where(and(eq(webhookEndpoints.merchantId, merchant.id), eq(webhookEndpoints.active, true)))
    .all();
  if (endpoints.length === 0) return [];

  const payload = JSON.stringify(buildPaymentEventPayload(intent, merchant, type));
  const eventId = JSON.parse(payload).id as string;
  const now = Date.now();

  const deliveries: WebhookDelivery[] = [];
  for (const endpoint of endpoints) {
    let delivery = db
      .select()
      .from(webhookDeliveries)
      .where(and(eq(webhookDeliveries.eventId, eventId), eq(webhookDeliveries.endpointId, endpoint.id)))
      .get();
    if (!delivery) {
      delivery = {
        id: `whd_${crypto.randomBytes(10).toString('hex')}`,
        endpointId: endpoint.id,
        merchantId: merchant.id,
        paymentIntentId: intent.id,
        eventId,
        eventType: type,
        payload,
        status: 'pending',
        attempts: 0,
        lastStatusCode: null,
        lastError: null,
        createdAt: now,
        deliveredAt: null,
      };
      try {
        db.insert(webhookDeliveries).values(delivery).run();
      } catch {
        delivery = db
          .select()
          .from(webhookDeliveries)
          .where(and(eq(webhookDeliveries.eventId, eventId), eq(webhookDeliveries.endpointId, endpoint.id)))
          .get()!;
      }
    }
    if (delivery.status === 'delivered') {
      deliveries.push(delivery);
      continue;
    }
    deliveries.push(await attemptDelivery(delivery, endpoint));
  }
  return deliveries;
}

export async function retryWebhookDelivery(merchantId: string, deliveryId: string): Promise<WebhookDelivery> {
  const db = getDb();
  const delivery = db
    .select()
    .from(webhookDeliveries)
    .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookDeliveries.merchantId, merchantId)))
    .get();
  if (!delivery) throw new ApiError(404, 'delivery_not_found', 'Webhook delivery not found.');
  const endpoint = db
    .select()
    .from(webhookEndpoints)
    .where(eq(webhookEndpoints.id, delivery.endpointId))
    .get();
  if (!endpoint) throw new ApiError(404, 'webhook_not_found', 'Webhook endpoint no longer exists.');
  return attemptDelivery(delivery, endpoint);
}

export function getIntentForEvent(intentId: string): PaymentIntent | null {
  return getDb().select().from(paymentIntents).where(eq(paymentIntents.id, intentId)).get() ?? null;
}

/**
 * Send a signed `webhook.test` event to one endpoint or all active endpoints
 * belonging to the merchant. Uses the same signing, SSRF validation and
 * delivery logging path as real payment events.
 */
export async function sendTestWebhookEvent(
  merchant: Merchant,
  endpointId?: string,
): Promise<WebhookDelivery[]> {
  const db = getDb();
  const allEndpoints = db
    .select()
    .from(webhookEndpoints)
    .where(and(eq(webhookEndpoints.merchantId, merchant.id), eq(webhookEndpoints.active, true)))
    .all();
  const endpoints = endpointId
    ? allEndpoints.filter((endpoint) => endpoint.id === endpointId)
    : allEndpoints;
  if (endpointId && endpoints.length === 0) {
    throw new ApiError(404, 'webhook_not_found', 'Active webhook endpoint not found.');
  }
  if (endpoints.length === 0) {
    throw new ApiError(422, 'no_webhook_endpoints', 'Create an active webhook endpoint before sending a test event.');
  }
  const now = Date.now();
  const eventId = `evt_test_${crypto.randomBytes(10).toString('hex')}`;
  const payload = JSON.stringify({
    id: eventId,
    type: 'webhook.test',
    createdAt: new Date(now).toISOString(),
    data: {
      merchantId: merchant.id,
      message: 'Test delivery from the COLXPND developer console.',
      test: true,
    },
  });
  const deliveries: WebhookDelivery[] = [];
  for (const endpoint of endpoints) {
    const delivery: WebhookDelivery = {
      id: `whd_${crypto.randomBytes(10).toString('hex')}`,
      endpointId: endpoint.id,
      merchantId: merchant.id,
      paymentIntentId: null,
      eventId,
      eventType: 'webhook.test',
      payload,
      status: 'pending',
      attempts: 0,
      lastStatusCode: null,
      lastError: null,
      createdAt: now,
      deliveredAt: null,
    };
    db.insert(webhookDeliveries).values(delivery).run();
    deliveries.push(await attemptDelivery(delivery, endpoint));
  }
  return deliveries;
}
