import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { withIdempotency } from '@/lib/services/idempotency';
import {
  authenticateMerchantRequest,
  publicMerchant,
} from '@/lib/services/merchants';
import {
  createPaymentIntent,
  listMerchantPaymentIntents,
  publicPaymentIntent,
} from '@/lib/services/payments';
import { getMerchantById } from '@/lib/services/merchants';
import { parseJsonBody, createPaymentSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'payments-create', { limit: 60, windowMs: 60_000 });
  const merchant = authenticateMerchantRequest(request);
  const body = await parseJsonBody(request, createPaymentSchema);
  const idempotencyKey = request.headers.get('idempotency-key');

  const result = await withIdempotency({
    merchantId: merchant.id,
    scope: 'payments.create',
    key: idempotencyKey,
    request: body,
    required: true,
    handler: async () => {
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
      return { status: 201, body: { payment }, resourceId: payment.id };
    },
  });

  return Response.json(result.body, {
    status: result.status,
    headers: { 'Idempotency-Replayed': result.replayed ? 'true' : 'false' },
  });
});

export const GET = apiHandler(async (request) => {
  rateLimit(request, 'payments-list', { limit: 60, windowMs: 60_000 });
  const merchant = authenticateMerchantRequest(request);
  const intents = listMerchantPaymentIntents(merchant.id, 100);
  return Response.json({
    merchant: publicMerchant(merchant),
    payments: intents.map((intent) => publicPaymentIntent(intent, merchant)),
  });
});
