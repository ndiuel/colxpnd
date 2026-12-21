import crypto from 'node:crypto';
import { z } from 'zod';
import { Colxpnd } from '@colxpnd/sdk';
import { apiHandler } from '@/lib/api';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db/client';
import { orders } from '@/lib/db/schema';
import { ApiError } from '@/lib/errors';
import { parseUnits, formatUnits } from '@/lib/amount';
import { rateLimit } from '@/lib/rate-limit';
import { getProduct } from '@/lib/store/catalog';
import { getDemoMerchant } from '@/lib/services/merchants';
import { parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const cartItemSchema = z.object({
  productId: z.string().min(1).max(80),
  quantity: z.number().int().min(1).max(10),
});

const bodySchema = z.object({
  items: z.array(cartItemSchema).min(1).max(20),
  customerName: z.string().max(120).optional(),
  customerEmail: z.string().email().max(200).optional(),
  customerWallet: z.string().regex(/^G[A-Z2-7]{55}$/).optional(),
});

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'store-checkout', { limit: 30, windowMs: 60_000 });
  const body = await parseJsonBody(request, bodySchema);
  const c = getConfig();
  const merchant = getDemoMerchant();
  if (!merchant) throw new ApiError(503, 'demo_store_not_seeded', 'Demo store merchant is not seeded yet. Run npm run seed.');
  if (!c.demoMerchantApiKey) throw new ApiError(503, 'demo_store_not_configured', 'Demo merchant API key is not configured.');
  if (!c.demoMerchantWallet) throw new ApiError(503, 'demo_store_not_configured', 'Demo merchant wallet is not configured.');

  // Server-side pricing: never trust prices or totals from the browser.
  const lines = body.items.map((item) => {
    const product = getProduct(item.productId);
    if (!product) throw new ApiError(400, 'unknown_product', `Unknown product: ${item.productId}`);
    const cents = parseUnits(product.priceUsd, 2);
    const lineRaw = cents * 100_000n * BigInt(item.quantity); // cents (2dp) → USDC 7dp
    return {
      productId: product.id,
      name: product.name,
      unitPriceUsd: product.priceUsd,
      quantity: item.quantity,
      lineTotalRaw: lineRaw.toString(),
      lineTotal: formatUnits(lineRaw, 7, 2),
    };
  });
  const totalRaw = lines.reduce((sum, line) => sum + BigInt(line.lineTotalRaw), 0n);
  if (totalRaw <= 0n) throw new ApiError(400, 'empty_order', 'Your cart is empty.');

  const orderRef = `NSC-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const amount = formatUnits(totalRaw, 7, 7);
  const idempotencyKey = `store-order-${orderRef}`;

  // The demo store talks to the same public API an external merchant uses,
  // using the official SDK with its server-side merchant API key.
  const colxpnd = new Colxpnd({ apiKey: c.demoMerchantApiKey, baseUrl: c.appUrl });
  const payment = await colxpnd.payments.create(
    {
      amount,
      currency: 'USDC',
      orderId: orderRef,
      description: 'Northstar Supply Co. order',
      customerWallet: body.customerWallet,
      metadata: {
        channel: 'demo_store',
        customerName: body.customerName ?? null,
        customerEmail: body.customerEmail ?? null,
      },
    },
    { idempotencyKey },
  );

  const now = Date.now();
  const orderId = `ord_${crypto.randomBytes(10).toString('hex')}`;
  getDb()
    .insert(orders)
    .values({
      id: orderId,
      merchantId: merchant.id,
      orderRef,
      itemsJson: JSON.stringify(lines),
      amountRaw: totalRaw.toString(),
      currency: 'USDC',
      status: 'pending',
      paymentIntentId: payment.id,
      customerWallet: body.customerWallet ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return Response.json(
    {
      order: {
        id: orderId,
        orderRef,
        total: formatUnits(totalRaw, 7, 2),
        totalRaw: totalRaw.toString(),
        currency: 'USDC',
        items: lines,
      },
      payment,
    },
    { status: 201 },
  );
});
