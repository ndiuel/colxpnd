import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db/client';
import { merchants, type Merchant } from '@/lib/db/schema';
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
  return `colx_live_${crypto.randomBytes(24).toString('hex')}`;
}

export function generateMerchantId(): string {
  return `mer_${crypto.randomBytes(10).toString('hex')}`;
}

export function createMerchant(name: string, walletAddress: string): { merchant: Merchant; apiKey: string } {
  if (!name || name.trim().length < 2) throw new ApiError(400, 'invalid_name', 'Merchant name is required.');
  if (!isValidAccountAddress(walletAddress)) {
    throw new ApiError(400, 'invalid_wallet', 'Merchant wallet must be a valid Stellar G... address.');
  }
  const apiKey = generateApiKey();
  const now = Date.now();
  const merchant: Merchant = {
    id: generateMerchantId(),
    name: name.trim(),
    walletAddress,
    apiKeyHash: hashApiKey(apiKey),
    apiKeyPrefix: apiKeyPrefix(apiKey),
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  getDb().insert(merchants).values(merchant).run();
  return { merchant, apiKey };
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
  const merchant = db.select().from(merchants).where(eq(merchants.apiKeyHash, keyHash)).get();
  if (!merchant || merchant.status !== 'active') {
    throw new ApiError(401, 'invalid_api_key', 'The merchant API key is invalid or inactive.');
  }
  const expected = Buffer.from(merchant.apiKeyHash, 'hex');
  const actual = Buffer.from(keyHash, 'hex');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    throw new ApiError(401, 'invalid_api_key', 'The merchant API key is invalid or inactive.');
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
