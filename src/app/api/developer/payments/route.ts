import { apiHandler } from '@/lib/api';
import { getConfig } from '@/lib/config';
import { ApiError } from '@/lib/errors';
import { rateLimit } from '@/lib/rate-limit';
import {
  assertSameOrigin,
  requireDeveloperSession,
  requireSessionMerchant,
} from '@/lib/services/developer';
import {
  createPaymentIntent,
  listMerchantPaymentIntents,
  publicPaymentIntent,
} from '@/lib/services/payments';
import { createPaymentSchema, parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = apiHandler(async (request) => {
  rateLimit(request, 'developer-payments-list', { limit: 120, windowMs: 60_000 });
  const session = requireDeveloperSession(request);
  const merchant = requireSessionMerchant(session);
  const c = getConfig();
  const payments = listMerchantPaymentIntents(merchant.id).map((intent) => {
    const payment = publicPaymentIntent(intent, merchant);
    return {
      ...payment,
      explorerUrl: intent.txHash ? `${c.explorerBaseUrl}/tx/${intent.txHash}` : null,
    };
  });
  return Response.json({ payments });
});

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'developer-payments-create', { limit: 40, windowMs: 60_000 });
  assertSameOrigin(request);
  const session = requireDeveloperSession(request);
  const merchant = requireSessionMerchant(session);
  if (merchant.status !== 'active' || merchant.onChainRegisteredAt === null) {
    throw new ApiError(
      409,
      'merchant_not_registered',
      'Complete on-chain merchant registration before creating payments in the playground.',
    );
  }
  const body = await parseJsonBody(request, createPaymentSchema);
  const payment = createPaymentIntent({
    merchant,
    amount: body.amount,
    currency: body.currency,
    orderId: body.orderId,
    customerWallet: body.customerWallet,
    description: body.description,
    expiresInSeconds: body.expiresInSeconds,
    metadata: body.metadata,
  });
  return Response.json({ payment }, { status: 201 });
});
