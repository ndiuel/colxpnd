import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { authenticateMerchantRequest } from '@/lib/services/merchants';
import { getPaymentIntentForMerchant } from '@/lib/services/payments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = apiHandler(async (request, context: { params: Promise<{ id: string }> }) => {
  rateLimit(request, 'payments-get', { limit: 120, windowMs: 60_000 });
  const merchant = authenticateMerchantRequest(request);
  const { id } = await context.params;
  const payment = getPaymentIntentForMerchant(id, merchant.id);
  return Response.json({ payment });
});
