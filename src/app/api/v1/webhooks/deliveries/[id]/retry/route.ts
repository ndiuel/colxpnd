import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { authenticateMerchantRequest } from '@/lib/services/merchants';
import { retryWebhookDelivery } from '@/lib/services/webhooks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request, context: { params: Promise<{ id: string }> }) => {
  rateLimit(request, 'webhooks-retry', { limit: 30, windowMs: 60_000 });
  const merchant = authenticateMerchantRequest(request);
  const { id } = await context.params;
  const delivery = await retryWebhookDelivery(merchant.id, id);
  return Response.json({ delivery });
});
