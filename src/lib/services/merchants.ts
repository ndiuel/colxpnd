import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db/client';
import { merchantKeyEvents, merchants, type Merchant, type MerchantKeyEvent } from '@/lib/db/schema';
import { ApiError } from '@/lib/errors';
import { isValidAccountAddress } from '@/lib/stellar/network';

export function hashApiKey(rawKey: string): string {
  const secret = getConfig().apiSecret;
  return crypto.createHmac('sha256', secret).update(rawKey).digest('hex');
}

export function apiKeyPrefix(rawKey: string): string {
  return rawKey.slice(0, 16);
}

export function generateApiKey(): string {
  const prefix = getConfig().isTestnet ? 'colx_test_' : 'colx_live_';
  return `${prefix}${crypto.randomBytes(24).toString('hex')}`;
}

export function generateMerchantId(): string {
  return `mer_${crypto.randomBytes(10).toString('hex')}`;
}

export function createMerchant(
  name: string,
  walletAddress: string,
  options?: { status?: 'active' | 'pending'; actorWallet?: string | null },
): { merchant: Merchant; apiKey: string } {
  const cleanName = name.trim();
  if (!cleanName || cleanName.length < 2) {
    throw new ApiError(400, 'invalid_name', 'Merchant name must be at least 2 characters.');
  }
  if (cleanName.length > 80) {
    throw new ApiError(400, 'invalid_name', 'Merchant name must be 80 characters or fewer.');
  }
  if (!isValidAccountAddress(walletAddress)) {
    throw new ApiError(400, 'invalid_wallet', 'Merchant wallet must be a valid Stellar G... address.');
  }
  if (getMerchantByWallet(walletAddress)) {
    throw new ApiError(409, 'merchant_exists', 'A merchant is already registered for this wallet.');
  }
  const apiKey = generateApiKey();
  const now = Date.now();
  const status = options?.status ?? 'active';
  const merchant: Merchant = {
    id: generateMerchantId(),
    name: cleanName,
    walletAddress,
    apiKeyHash: hashApiKey(apiKey),
    apiKeyPrefix: apiKeyPrefix(apiKey),
    apiKeyStatus: 'active',
    apiKeyCreatedAt: now,
    apiKeyLastUsedAt: null,
    apiKeyRevokedAt: null,
    onChainRegisteredAt: null,
    registrationTxHash: null,
    status,
    createdAt: now,
    updatedAt: now,
  };
  getDb().transaction((tx) => {
    tx.insert(merchants).values(merchant).run();
    tx.insert(merchantKeyEvents)
      .values({
        id: `mke_${crypto.randomBytes(10).toString('hex')}`,
        merchantId: merchant.id,
        event: 'issued',
        keyPrefix: merchant.apiKeyPrefix,
        actorWallet: options?.actorWallet ?? walletAddress,
        createdAt: now,
      })
      .run();
  });
  return { merchant, apiKey };
}

export function rotateMerchantApiKey(
  merchantId: string,
  actorWallet: string | null = null,
): { merchant: Merchant; apiKey: string } {
  const existing = getMerchantById(merchantId);
  if (!existing) throw new ApiError(404, 'merchant_not_found', 'Merchant not found.');
  const apiKey = generateApiKey();
  const now = Date.now();
  const event = existing.apiKeyStatus === 'revoked' ? 'issued' : 'rotated';
  getDb().transaction((tx) => {
    tx.update(merchants)
      .set({
        apiKeyHash: hashApiKey(apiKey),
        apiKeyPrefix: apiKeyPrefix(apiKey),
        apiKeyStatus: 'active',
        apiKeyCreatedAt: now,
        apiKeyLastUsedAt: null,
        apiKeyRevokedAt: null,
        updatedAt: now,
      })
      .where(eq(merchants.id, merchantId))
      .run();
    tx.insert(merchantKeyEvents)
      .values({
        id: `mke_${crypto.randomBytes(10).toString('hex')}`,
        merchantId,
        event,
        keyPrefix: apiKeyPrefix(apiKey),
        actorWallet,
        createdAt: now,
      })
      .run();
  });
  return { merchant: getMerchantById(merchantId)!, apiKey };
}

export function revokeMerchantApiKey(merchantId: string, actorWallet: string | null = null): Merchant {
  const existing = getMerchantById(merchantId);
  if (!existing) throw new ApiError(404, 'merchant_not_found', 'Merchant not found.');
  if (existing.apiKeyStatus === 'revoked') return existing;
  const now = Date.now();
  getDb().transaction((tx) => {
    tx.update(merchants)
      .set({
        apiKeyStatus: 'revoked',
        apiKeyRevokedAt: now,
        updatedAt: now,
      })
      .where(eq(merchants.id, merchantId))
      .run();
    tx.insert(merchantKeyEvents)
      .values({
        id: `mke_${crypto.randomBytes(10).toString('hex')}`,
        merchantId,
        event: 'revoked',
        keyPrefix: existing.apiKeyPrefix,
        actorWallet,
        createdAt: now,
      })
      .run();
  });
  return getMerchantById(merchantId)!;
}

export function listMerchantKeyEvents(merchantId: string, limit = 25): MerchantKeyEvent[] {
  return getDb()
    .select()
    .from(merchantKeyEvents)
    .where(eq(merchantKeyEvents.merchantId, merchantId))
    .orderBy(desc(merchantKeyEvents.createdAt))
    .limit(Math.min(limit, 100))
    .all();
}

export function authenticateMerchantRequest(req: Request): Merchant {
  const auth = req.headers.get('authorization');
  const headerKey = req.headers.get('x-api-key');
  const rawKey = auth?.toLowerCase().startsWith('bearer ')
    ? auth.slice(7).trim()
    : headerKey?.trim() ?? '';
  if (!rawKey) {
    throw new ApiError(401, 'missing_api_key', 'Provide a merchant API key via Authorization: Bearer <key>.');
  }
  if (rawKey.length > 200) {
    throw new ApiError(401, 'invalid_api_key', 'The merchant API key is invalid or inactive.');
  }
  // Look up by the HMAC digest itself instead of the short prefix, so key
  // verification is exact and cannot collide across merchants.
  const keyHash = hashApiKey(rawKey);
  const db = getDb();
  let merchant = db.select().from(merchants).where(eq(merchants.apiKeyHash, keyHash)).get();
  if (!merchant || merchant.status !== 'active' || merchant.apiKeyStatus !== 'active') {
    throw new ApiError(401, 'invalid_api_key', 'The merchant API key is invalid or inactive.');
  }
  const expected = Buffer.from(merchant.apiKeyHash, 'hex');
  const actual = Buffer.from(keyHash, 'hex');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    throw new ApiError(401, 'invalid_api_key', 'The merchant API key is invalid or inactive.');
  }
  const now = Date.now();
  if (!merchant.apiKeyLastUsedAt || now - merchant.apiKeyLastUsedAt > 60_000) {
    db.update(merchants)
      .set({ apiKeyLastUsedAt: now })
      .where(eq(merchants.id, merchant.id))
      .run();
    merchant = { ...merchant, apiKeyLastUsedAt: now };
  }
  return merchant;
}

export function getMerchantById(id: string): Merchant | null {
  return getDb().select().from(merchants).where(eq(merchants.id, id)).get() ?? null;
}

export function getMerchantByWallet(walletAddress: string): Merchant | null {
  return getDb().select().from(merchants).where(eq(merchants.walletAddress, walletAddress)).get() ?? null;
}

export function getDemoMerchant(): Merchant | null {
  const c = getConfig();
  if (c.demoMerchantWallet) {
    const byWallet = getMerchantByWallet(c.demoMerchantWallet);
    if (byWallet) return byWallet;
  }
  return getMerchantById('mer_demo');
}

export function ensureDemoMerchant(): Merchant {
  const c = getConfig();
  if (!c.demoMerchantWallet) {
    throw new Error('DEMO_MERCHANT_WALLET is not configured');
  }
  if (!c.demoMerchantApiKey) {
    throw new Error('DEMO_MERCHANT_API_KEY is not configured');
  }
  const existing = getMerchantByWallet(c.demoMerchantWallet);
  const now = Date.now();
  if (existing) {
    getDb()
      .update(merchants)
      .set({
        name: c.demoMerchantName,
        apiKeyHash: hashApiKey(c.demoMerchantApiKey),
        apiKeyPrefix: apiKeyPrefix(c.demoMerchantApiKey),
        apiKeyStatus: 'active',
        apiKeyCreatedAt: existing.apiKeyCreatedAt ?? now,
        apiKeyRevokedAt: null,
        status: 'active',
        updatedAt: now,
      })
      .where(eq(merchants.id, existing.id))
      .run();
    return getMerchantById(existing.id)!;
  }
  const merchant: Merchant = {
    id: 'mer_demo',
    name: c.demoMerchantName,
    walletAddress: c.demoMerchantWallet,
    apiKeyHash: hashApiKey(c.demoMerchantApiKey),
    apiKeyPrefix: apiKeyPrefix(c.demoMerchantApiKey),
    apiKeyStatus: 'active',
    apiKeyCreatedAt: now,
    apiKeyLastUsedAt: null,
    apiKeyRevokedAt: null,
    onChainRegisteredAt: null,
    registrationTxHash: null,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  getDb().insert(merchants).values(merchant).run();
  return merchant;
}

export function publicMerchant(merchant: Merchant) {
  return {
    id: merchant.id,
    name: merchant.name,
    walletAddress: merchant.walletAddress,
  };
}

/** Session-authenticated developer console view (never includes the key hash). */
export function developerMerchantView(merchant: Merchant) {
  return {
    id: merchant.id,
    name: merchant.name,
    walletAddress: merchant.walletAddress,
    status: merchant.status,
    onChainRegistered: merchant.status === 'active' && merchant.onChainRegisteredAt !== null,
    onChainRegisteredAt: merchant.onChainRegisteredAt,
    registrationTxHash: merchant.registrationTxHash,
    apiKey: {
      prefix: merchant.apiKeyPrefix,
      status: merchant.apiKeyStatus,
      createdAt: merchant.apiKeyCreatedAt,
      lastUsedAt: merchant.apiKeyLastUsedAt,
      revokedAt: merchant.apiKeyRevokedAt,
    },
    createdAt: merchant.createdAt,
    updatedAt: merchant.updatedAt,
  };
}
