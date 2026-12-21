import { describe, expect, it } from 'vitest';
import {
  createPaymentSchema,
  createWebhookSchema,
  preparePaymentSchema,
  quoteRequestSchema,
} from '@/lib/validation';

const WALLET = 'GAQTTFUEU7FNWSTNCCHA7VJ6XEJZR5JMVLG5Z7OGWJP6QEUU3RKACIK5';
const ASSET = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';

describe('validation schemas', () => {
  it('accepts valid quote requests and rejects bad wallets/assets', () => {
    expect(
      quoteRequestSchema.safeParse({
        wallet: WALLET,
        collateralAsset: ASSET,
        collateralAmount: '100',
        borrowAmount: '10',
      }).success,
    ).toBe(true);
    expect(
      quoteRequestSchema.safeParse({
        wallet: 'not-a-wallet',
        collateralAsset: ASSET,
        borrowAmount: '10',
      }).success,
    ).toBe(false);
    expect(
      quoteRequestSchema.safeParse({
        wallet: WALLET,
        collateralAsset: 'G' + ASSET.slice(1),
        borrowAmount: '10',
      }).success,
    ).toBe(false);
  });

  it('restricts order ids to safe characters and bounded length', () => {
    const base = { amount: '5.00', orderId: 'ORDER-1001' };
    expect(createPaymentSchema.safeParse(base).success).toBe(true);
    expect(createPaymentSchema.safeParse({ ...base, orderId: 'bad order id' }).success).toBe(false);
    expect(createPaymentSchema.safeParse({ ...base, orderId: 'x'.repeat(65) }).success).toBe(false);
    expect(createPaymentSchema.safeParse({ ...base, orderId: '' }).success).toBe(false);
    expect(createPaymentSchema.safeParse({ ...base, expiresInSeconds: 5 }).success).toBe(false);
    expect(createPaymentSchema.safeParse({ ...base, expiresInSeconds: 999999 }).success).toBe(false);
  });

  it('restricts checkout methods and webhook URLs', () => {
    expect(preparePaymentSchema.safeParse({ wallet: WALLET, method: 'colxpnd' }).success).toBe(true);
    expect(preparePaymentSchema.safeParse({ wallet: WALLET, method: 'usdc' }).success).toBe(true);
    expect(preparePaymentSchema.safeParse({ wallet: WALLET, method: 'other' }).success).toBe(false);
    expect(createWebhookSchema.safeParse({ url: 'https://example.com/hook' }).success).toBe(true);
    expect(createWebhookSchema.safeParse({ url: 'not a url' }).success).toBe(false);
    expect(createWebhookSchema.safeParse({ url: 'https://example.com/hook', secret: 'short' }).success).toBe(false);
  });
});
