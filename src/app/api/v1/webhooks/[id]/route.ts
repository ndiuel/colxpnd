import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { authenticateMerchantRequest } from '@/lib/services/merchants';
import { deleteWebhookEndpoint } from '@/lib/services/webhooks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = apiHandler(async (request, context: { params: Promise<{ id: string }> }) => {
  rateLimit(request, 'webhooks-delete', { limit: 30, windowMs: 60_000 });
  const merchant = authenticateMerchantRequest(request);
  const { id } = await context.params;
  deleteWebhookEndpoint(merchant.id, id);
  return Response.json({ deleted: true });
});
