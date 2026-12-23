import { desc, eq } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db/client';
import {
  orders,
  paymentIntents,
  webhookDeliveries,
  webhookEndpoints,
  type Merchant,
  type PaymentIntent,
} from '@/lib/db/schema';
import { formatUnits } from '@/lib/amount';
import { getMerchantById } from './merchants';
import { expireStaleIntents, publicPaymentIntent } from './payments';
import { fetchChainTransaction } from '@/lib/stellar/tx';

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

export interface MerchantPaymentRow {
  id: string;
  orderId: string;
  status: PaymentIntent['status'];
  amount: string;
  amountRaw: string;
  currency: string;
  customerWallet: string | null;
  txHash: string | null;
  explorerUrl: string | null;
  paidAt: string | null;
  createdAt: string;
  expiresAt: string;
  failureReason: string | null;
  chainStatus: string | null;
  chainLedger: number | null;
  chainVerified: boolean | null;
  checkoutUrl: string;
}

export async function getMerchantDashboard(merchantId: string) {
  const c = getConfig();
  const merchant = getMerchantById(merchantId);
  if (!merchant) return null;
  expireStaleIntents();
  const db = getDb();
  const intents = db
    .select()
    .from(paymentIntents)
    .where(eq(paymentIntents.merchantId, merchantId))
    .orderBy(desc(paymentIntents.createdAt))
    .limit(100)
    .all();

  // Live on-chain verification for recent transactions.
  const toVerify = intents.filter((i) => i.txHash).slice(0, 20);
  const chainResults = new Map<string, { status: string; ledger: number | null }>();
  await mapWithConcurrency(toVerify, 5, async (intent) => {
    try {
      const chain = await fetchChainTransaction(intent.txHash!);
      chainResults.set(intent.txHash!, {
        status: chain.status,
        ledger: chain.ledger ?? null,
      });
    } catch {
      chainResults.set(intent.txHash!, { status: 'UNKNOWN', ledger: null });
    }
  });

  let totalReceivedRaw = 0n;
  let successful = 0;
  let pending = 0;
  let failed = 0;
  let expired = 0;
  for (const intent of intents) {
    if (intent.status === 'paid') {
      successful += 1;
      totalReceivedRaw += BigInt(intent.amountRaw);
    } else if (intent.status === 'pending' || intent.status === 'processing') {
      pending += 1;
    } else if (intent.status === 'failed') {
      failed += 1;
    } else if (intent.status === 'expired') {
      expired += 1;
    }
  }

  const payments: MerchantPaymentRow[] = intents.map((intent) => {
    const publicIntent = publicPaymentIntent(intent, merchant);
    const chain = intent.txHash ? chainResults.get(intent.txHash) : null;
    return {
      id: intent.id,
      orderId: intent.orderRef,
      status: intent.status,
      amount: formatUnits(BigInt(intent.amountRaw), 7, 2),
      amountRaw: intent.amountRaw,
      currency: intent.currency,
      customerWallet: intent.customerWallet,
      txHash: intent.txHash,
      explorerUrl: intent.txHash ? `${c.explorerBaseUrl}/tx/${intent.txHash}` : null,
      paidAt: publicIntent.paidAt,
      createdAt: publicIntent.createdAt,
      expiresAt: publicIntent.expiresAt,
      failureReason: intent.failureReason,
      chainStatus: chain?.status ?? null,
      chainLedger: chain?.ledger ?? null,
      chainVerified: chain
        ? intent.status === 'paid'
          ? chain.status === 'SUCCESS'
          : intent.status === 'failed'
            ? chain.status === 'FAILED'
            : null
        : null,
      checkoutUrl: publicIntent.checkoutUrl,
    };
  });

  const merchantOrders = db
    .select()
    .from(orders)
    .where(eq(orders.merchantId, merchantId))
    .orderBy(desc(orders.createdAt))
    .limit(50)
    .all()
    .map((order) => ({
      id: order.id,
      orderRef: order.orderRef,
      status: order.status,
      amountRaw: order.amountRaw,
      amount: formatUnits(BigInt(order.amountRaw), 7, 2),
      currency: order.currency,
      paymentIntentId: order.paymentIntentId,
      customerWallet: order.customerWallet,
      items: safeJson(order.itemsJson),
      createdAt: new Date(order.createdAt).toISOString(),
      updatedAt: new Date(order.updatedAt).toISOString(),
    }));

  const endpoints = db
    .select()
    .from(webhookEndpoints)
    .where(eq(webhookEndpoints.merchantId, merchantId))
    .orderBy(desc(webhookEndpoints.createdAt))
    .all()
    .map(({ secret: _secret, ...rest }) => ({ ...rest, secretPreview: `••••${_secret.slice(-4)}` }));

  const deliveries = db
    .select()
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.merchantId, merchantId))
    .orderBy(desc(webhookDeliveries.createdAt))
    .limit(25)
    .all();

  return {
    merchant: { id: merchant.id, name: merchant.name, walletAddress: merchant.walletAddress },
    stats: {
      totalReceivedRaw: totalReceivedRaw.toString(),
      totalReceived: formatUnits(totalReceivedRaw, 7, 2),
      successful,
      pending,
      failed,
      expired,
      total: intents.length,
    },
    payments,
    orders: merchantOrders,
    webhooks: { endpoints, deliveries },
  };
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export function getStoreOrderByRef(orderRef: string) {
  const db = getDb();
  const order = db.select().from(orders).where(eq(orders.orderRef, orderRef)).get();
  if (!order) return null;
  const merchant = getMerchantById(order.merchantId);
  if (!merchant) return null;
  const intent = order.paymentIntentId
    ? db.select().from(paymentIntents).where(eq(paymentIntents.id, order.paymentIntentId)).get() ?? null
    : null;
  return {
    order: {
      id: order.id,
      orderRef: order.orderRef,
      status: order.status,
      amount: formatUnits(BigInt(order.amountRaw), 7, 2),
      amountRaw: order.amountRaw,
      currency: order.currency,
      items: safeJson(order.itemsJson) as Array<{
        productId: string;
        name: string;
        quantity: number;
        unitPriceUsd: string;
        lineTotal: string;
        lineTotalRaw: string;
      }>,
      createdAt: new Date(order.createdAt).toISOString(),
      updatedAt: new Date(order.updatedAt).toISOString(),
    },
    merchant: { id: merchant.id, name: merchant.name, walletAddress: merchant.walletAddress },
    payment: intent ? publicPaymentIntent(intent, merchant) : null,
  };
}

export function getMerchantByWalletForDemo(): Merchant | null {
  const c = getConfig();
  return c.demoMerchantWallet ? getMerchantById('mer_demo') : null;
}
