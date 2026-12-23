import crypto from 'node:crypto';
import { and, desc, eq, inArray, isNull, lt } from 'drizzle-orm';
import { getConfig, requireAdapterConfig, requireIntentSigner } from '@/lib/config';
import { getDb } from '@/lib/db/client';
import { orders, paymentIntents, type Merchant, type PaymentIntent } from '@/lib/db/schema';
import { ApiError } from '@/lib/errors';
import { formatUnits, parseUnits } from '@/lib/amount';
import { loadPortfolio } from '@/lib/stellar/blend';
import {
  buildBorrowAndPayOperation,
  buildUsdcTransferOperation,
  prepareOperationTransaction,
} from '@/lib/stellar/adapter';
import {
  buildIntentMessage,
  computeOrderHash,
  createNonce,
  orderHashHex,
  signIntentMessage,
  stellarNetworkId,
} from '@/lib/stellar/intent';
import { calculateBorrowQuote, type BorrowQuote } from './quotes';
import { getMerchantById } from './merchants';
import { isValidAccountAddress } from '@/lib/stellar/network';

const DEFAULT_EXPIRY_SECONDS = 15 * 60;
const MIN_REMAINING_MS = 15_000;

export interface PublicPaymentIntent {
  id: string;
  status: PaymentIntent['status'];
  amount: string;
  amountRaw: string;
  currency: string;
  orderId: string;
  description: string | null;
  merchant: { id: string; name: string; walletAddress: string };
  customerWallet: string | null;
  txHash: string | null;
  paidAt: string | null;
  expiresAt: string;
  createdAt: string;
  expiresAtMs: number;
  /** Hosted checkout link customers can open without any integration code. */
  checkoutUrl: string;
}

export function expireStaleIntents(): void {
  const now = Date.now();
  getDb()
    .update(paymentIntents)
    .set({ status: 'expired', updatedAt: now })
    .where(and(eq(paymentIntents.status, 'pending'), lt(paymentIntents.expiresAt, now)))
    .run();
}

export function paymentCheckoutUrl(paymentId: string): string {
  const base = getConfig().appUrl.replace(/\/+$/, '');
  return `${base}/pay/${encodeURIComponent(paymentId)}`;
}

export function publicPaymentIntent(intent: PaymentIntent, merchant: Merchant): PublicPaymentIntent {
  return {
    id: intent.id,
    status: intent.status,
    amount: formatUnits(BigInt(intent.amountRaw), 7, 7),
    amountRaw: intent.amountRaw,
    currency: intent.currency,
    orderId: intent.orderRef,
    description: intent.description,
    merchant: { id: merchant.id, name: merchant.name, walletAddress: merchant.walletAddress },
    customerWallet: intent.customerWallet,
    txHash: intent.txHash,
    paidAt: intent.paidAt ? new Date(intent.paidAt).toISOString() : null,
    expiresAt: new Date(intent.expiresAt).toISOString(),
    createdAt: new Date(intent.createdAt).toISOString(),
    expiresAtMs: intent.expiresAt,
    checkoutUrl: paymentCheckoutUrl(intent.id),
  };
}

export function createPaymentIntent(params: {
  merchant: Merchant;
  amount: string;
  currency?: string;
  orderId: string;
  customerWallet?: string;
  description?: string;
  expiresInSeconds?: number;
  metadata?: Record<string, unknown>;
}): PublicPaymentIntent {
  const { merchant } = params;
  const currency = (params.currency || 'USDC').toUpperCase();
  if (currency !== 'USDC') {
    throw new ApiError(422, 'unsupported_currency', 'Only USDC payments are supported.');
  }
  let amountRaw: bigint;
  try {
    amountRaw = parseUnits(params.amount, 7);
  } catch (err) {
    throw new ApiError(400, 'invalid_amount', err instanceof Error ? err.message : 'Invalid amount.');
  }
  if (amountRaw <= 0n) throw new ApiError(400, 'invalid_amount', 'Amount must be greater than zero.');
  if (params.customerWallet && !isValidAccountAddress(params.customerWallet)) {
    throw new ApiError(400, 'invalid_wallet', 'customerWallet must be a valid Stellar G... address.');
  }
  const now = Date.now();
  const expiresIn = params.expiresInSeconds ?? DEFAULT_EXPIRY_SECONDS;
  const intent: PaymentIntent = {
    id: `pi_${crypto.randomBytes(12).toString('hex')}`,
    merchantId: merchant.id,
    orderRef: params.orderId,
    amountRaw: amountRaw.toString(),
    currency,
    description: params.description ?? null,
    status: 'pending',
    customerWallet: params.customerWallet ?? null,
    orderHash: null,
    txHash: null,
    failureReason: null,
    metadata: params.metadata ? JSON.stringify(params.metadata) : null,
    expiresAt: now + expiresIn * 1000,
    paidAt: null,
    createdAt: now,
    updatedAt: now,
  };
  try {
    getDb().insert(paymentIntents).values(intent).run();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/UNIQUE/i.test(message)) {
      throw new ApiError(409, 'order_ref_exists', 'A payment intent with this order reference already exists for this merchant.');
    }
    throw err;
  }
  return publicPaymentIntent(intent, merchant);
}

export function getIntentAndMerchant(id: string): { intent: PaymentIntent; merchant: Merchant } {
  expireStaleIntents();
  const intent = getDb().select().from(paymentIntents).where(eq(paymentIntents.id, id)).get();
  if (!intent) throw new ApiError(404, 'payment_not_found', 'Payment intent not found.');
  const merchant = getMerchantById(intent.merchantId);
  if (!merchant) throw new ApiError(500, 'merchant_missing', 'Merchant record is missing.');
  return { intent, merchant };
}

export function getPublicPaymentIntent(id: string): PublicPaymentIntent {
  const { intent, merchant } = getIntentAndMerchant(id);
  return publicPaymentIntent(intent, merchant);
}

export function getPaymentIntentForMerchant(id: string, merchantId: string): PublicPaymentIntent {
  const { intent, merchant } = getIntentAndMerchant(id);
  if (intent.merchantId !== merchantId) {
    throw new ApiError(404, 'payment_not_found', 'Payment intent not found.');
  }
  return publicPaymentIntent(intent, merchant);
}

export function listMerchantPaymentIntents(merchantId: string, limit = 100): PaymentIntent[] {
  expireStaleIntents();
  return getDb()
    .select()
    .from(paymentIntents)
    .where(eq(paymentIntents.merchantId, merchantId))
    .orderBy(desc(paymentIntents.createdAt))
    .limit(Math.min(limit, 200))
    .all();
}

function parseMetadata(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export interface PreparePaymentResponse {
  payment: PublicPaymentIntent;
  method: 'colxpnd' | 'usdc';
  quote: BorrowQuote | UsdcPaymentQuote;
  xdr: string;
  hash: string;
  networkPassphrase: string;
  adapterAddress?: string;
  expiresAt: string;
}

export interface UsdcPaymentQuote {
  method: 'usdc';
  wallet: string;
  amount: string;
  amountRaw: string;
  currency: 'USDC';
  walletUsdcBalance: string;
  walletUsdcBalanceRaw: string;
  merchant: { name: string; walletAddress: string };
  expiresAt: string;
  warnings: string[];
}

function appendPreparedHash(meta: Record<string, unknown>, hash: string): string[] {
  const existing = Array.isArray(meta.preparedTxHashes)
    ? (meta.preparedTxHashes as unknown[]).filter((value): value is string => typeof value === 'string')
    : [];
  return Array.from(new Set([...existing, hash])).slice(-10);
}

export async function preparePaymentIntent(params: {
  id: string;
  wallet: string;
  method?: 'colxpnd' | 'usdc';
  collateralAsset?: string;
  collateralAmount?: string;
}): Promise<PreparePaymentResponse> {
  let { intent, merchant } = getIntentAndMerchant(params.id);
  const now = Date.now();
  const method = params.method ?? 'colxpnd';
  const { wallet } = params;
  if (!isValidAccountAddress(wallet)) {
    throw new ApiError(400, 'invalid_wallet', 'Connect a valid Stellar wallet.');
  }
  if (intent.status === 'paid') {
    throw new ApiError(409, 'already_paid', 'This payment has already been completed on-chain.');
  }
  if (intent.status === 'processing') {
    throw new ApiError(409, 'payment_processing', 'A transaction for this payment is already awaiting confirmation.');
  }
  if (intent.status === 'failed') {
    throw new ApiError(409, 'payment_failed', 'This payment attempt failed. Create a new payment to try again.');
  }
  if (intent.status === 'expired' || intent.expiresAt <= now) {
    throw new ApiError(410, 'payment_expired', 'This payment intent has expired. Refresh checkout to create a new one.');
  }
  if (intent.expiresAt - now < MIN_REMAINING_MS) {
    throw new ApiError(410, 'payment_expired', 'This payment intent is about to expire. Refresh checkout to create a new one.');
  }
  if (intent.customerWallet && intent.customerWallet !== wallet) {
    throw new ApiError(403, 'wallet_mismatch', 'This payment is bound to a different customer wallet.');
  }
  if (!intent.customerWallet) {
    // Atomically bind the intent to the first wallet that prepares it so two
    // concurrent payers cannot race over the customer wallet binding.
    getDb()
      .update(paymentIntents)
      .set({ customerWallet: wallet, updatedAt: now })
      .where(and(eq(paymentIntents.id, intent.id), isNull(paymentIntents.customerWallet)))
      .run();
    const locked = getDb().select().from(paymentIntents).where(eq(paymentIntents.id, intent.id)).get();
    if (!locked) throw new ApiError(404, 'payment_not_found', 'Payment intent not found.');
    if (locked.customerWallet !== wallet) {
      throw new ApiError(403, 'wallet_mismatch', 'This payment is bound to a different customer wallet.');
    }
    intent = locked;
  }
  const amountRaw = BigInt(intent.amountRaw);
  const c = getConfig();

  if (method === 'usdc') {
    const loaded = await loadPortfolio(wallet, { fresh: true });
    const usdcBalance = loaded.portfolio.balances.tokens[c.usdcAddress];
    if (!loaded.portfolio.balances.usdcTrustline || !usdcBalance) {
      throw new ApiError(
        422,
        'usdc_trustline_missing',
        'Your wallet needs a USDC trustline to pay with USDC. Add the Blend testnet USDC asset first.',
      );
    }
    if (BigInt(usdcBalance.spendableRaw) < amountRaw) {
      throw new ApiError(
        422,
        'insufficient_balance',
        `Insufficient USDC balance. You have ${formatUnits(BigInt(usdcBalance.spendableRaw), 7, 4)} USDC.`,
      );
    }
    const operation = buildUsdcTransferOperation({
      from: wallet,
      to: merchant.walletAddress,
      amountRaw,
    });
    const prepared = await prepareOperationTransaction(wallet, operation);
    const previous = parseMetadata(intent.metadata);
    const meta = {
      ...previous,
      flow: 'usdc_transfer',
      method: 'usdc',
      preparedTxHash: prepared.hash,
      preparedTxHashes: appendPreparedHash(previous, prepared.hash),
    };
    getDb()
      .update(paymentIntents)
      .set({
        customerWallet: intent.customerWallet ?? wallet,
        metadata: JSON.stringify(meta),
        updatedAt: now,
      })
      .where(eq(paymentIntents.id, intent.id))
      .run();
    const updated = getDb().select().from(paymentIntents).where(eq(paymentIntents.id, intent.id)).get()!;
    const quote: UsdcPaymentQuote = {
      method: 'usdc',
      wallet,
      amount: formatUnits(amountRaw, 7, 7),
      amountRaw: amountRaw.toString(),
      currency: 'USDC',
      walletUsdcBalance: formatUnits(BigInt(usdcBalance.spendableRaw), 7, 4),
      walletUsdcBalanceRaw: usdcBalance.spendableRaw,
      merchant: { name: merchant.name, walletAddress: merchant.walletAddress },
      expiresAt: new Date(intent.expiresAt).toISOString(),
      warnings: ['This sends USDC directly from your wallet to the merchant.'],
    };
    return {
      payment: publicPaymentIntent(updated, merchant),
      method: 'usdc',
      quote,
      xdr: prepared.xdr,
      hash: prepared.hash,
      networkPassphrase: prepared.networkPassphrase,
      expiresAt: new Date(intent.expiresAt).toISOString(),
    };
  }

  if (!params.collateralAsset) {
    throw new ApiError(400, 'collateral_required', 'Choose a collateral asset to borrow against.');
  }
  const loaded = await loadPortfolio(wallet, { fresh: true });
  const collateralReserve = loaded.data.reserves.find((r) => r.assetId === params.collateralAsset);
  if (!collateralReserve) {
    throw new ApiError(422, 'unsupported_collateral', 'This asset is not supported by the Blend pool.');
  }
  let collateralAmountRaw: bigint;
  try {
    collateralAmountRaw = params.collateralAmount
      ? parseUnits(params.collateralAmount, collateralReserve.decimals)
      : 0n;
  } catch (err) {
    throw new ApiError(400, 'invalid_amount', err instanceof Error ? err.message : 'Invalid collateral amount.');
  }
  const quote = await calculateBorrowQuote(
    {
      wallet,
      collateralAsset: params.collateralAsset,
      collateralAmountRaw,
      borrowAmountRaw: amountRaw,
    },
    loaded,
  );

  const signer = requireIntentSigner();
  const adapter = requireAdapterConfig();
  const signedExpiry = Math.floor(Math.min(intent.expiresAt, now + 10 * 60 * 1000) / 1000);
  if (signedExpiry <= Math.floor(now / 1000) + 10) {
    throw new ApiError(410, 'payment_expired', 'This payment intent is too close to expiry. Refresh checkout.');
  }
  const nonce = createNonce();
  const message = buildIntentMessage({
    adapterAddress: adapter.adapterAddress,
    networkId: stellarNetworkId(c.networkPassphrase),
    user: wallet,
    merchant: merchant.walletAddress,
    amountRaw,
    expiry: signedExpiry,
    nonce,
    orderId: intent.orderRef,
  });
  const signature = signIntentMessage(signer, message);
  if (signature.length !== 64) throw new ApiError(500, 'signing_failed', 'Unable to sign payment intent.');

  const operation = buildBorrowAndPayOperation({
    user: wallet,
    merchant: merchant.walletAddress,
    amountRaw,
    orderId: intent.orderRef,
    collateralAsset: params.collateralAsset,
    collateralAmountRaw,
    expiry: signedExpiry,
    nonce,
    signature,
  });
  const prepared = await prepareOperationTransaction(wallet, operation);

  const orderHash = orderHashHex(merchant.walletAddress, intent.orderRef);
  const previous = parseMetadata(intent.metadata);
  const meta = {
    ...previous,
    flow: 'borrow_and_pay',
    method: 'colxpnd',
    preparedTxHash: prepared.hash,
    preparedTxHashes: appendPreparedHash(previous, prepared.hash),
    collateralAsset: params.collateralAsset,
    collateralAmountRaw: collateralAmountRaw.toString(),
    signedExpiry,
    nonce: nonce.toString('hex'),
  };
  getDb()
    .update(paymentIntents)
    .set({
      customerWallet: intent.customerWallet ?? wallet,
      orderHash,
      metadata: JSON.stringify(meta),
      updatedAt: now,
    })
    .where(eq(paymentIntents.id, intent.id))
    .run();
  const updated = getDb().select().from(paymentIntents).where(eq(paymentIntents.id, intent.id)).get()!;

  return {
    payment: publicPaymentIntent(updated, merchant),
    method: 'colxpnd',
    quote,
    xdr: prepared.xdr,
    hash: prepared.hash,
    networkPassphrase: prepared.networkPassphrase,
    adapterAddress: adapter.adapterAddress,
    expiresAt: new Date(intent.expiresAt).toISOString(),
  };
}

export function createLinkedOrder(params: {
  merchantId: string;
  orderRef: string;
  items: unknown;
  amountRaw: bigint;
  currency?: string;
}): { id: string } {
  const now = Date.now();
  const id = `ord_${crypto.randomBytes(10).toString('hex')}`;
  getDb()
    .insert(orders)
    .values({
      id,
      merchantId: params.merchantId,
      orderRef: params.orderRef,
      itemsJson: JSON.stringify(params.items),
      amountRaw: params.amountRaw.toString(),
      currency: params.currency ?? 'USDC',
      status: 'pending',
      paymentIntentId: null,
      customerWallet: null,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return { id };
}

export function linkOrderToIntent(orderId: string, intentId: string): void {
  getDb()
    .update(orders)
    .set({ paymentIntentId: intentId, updatedAt: Date.now() })
    .where(eq(orders.id, orderId))
    .run();
}

export function cancelIntentForOrder(orderId: string, intentId: string): void {
  const db = getDb();
  const now = Date.now();
  const order = db.select().from(orders).where(eq(orders.id, orderId)).get();
  if (!order || order.status === 'paid') return;
  db.update(orders).set({ status: 'expired', updatedAt: now }).where(eq(orders.id, orderId)).run();
  const intent = db.select().from(paymentIntents).where(eq(paymentIntents.id, intentId)).get();
  if (intent && intent.status === 'pending') {
    db.update(paymentIntents)
      .set({ status: 'expired', updatedAt: now })
      .where(eq(paymentIntents.id, intentId))
      .run();
  }
}

/** Mark stale `processing` intents as failed when no matching chain tx can be found. */
export function expireProcessingIntent(intentId: string, reason: string): void {
  const db = getDb();
  const intent = db.select().from(paymentIntents).where(eq(paymentIntents.id, intentId)).get();
  if (!intent || intent.status === 'paid') return;
  const now = Date.now();
  db.update(paymentIntents)
    .set({ status: 'failed', failureReason: reason, updatedAt: now })
    .where(and(eq(paymentIntents.id, intentId), inArray(paymentIntents.status, ['pending', 'processing'])))
    .run();
  db.update(orders).set({ status: 'failed', updatedAt: now }).where(eq(orders.paymentIntentId, intentId)).run();
}
