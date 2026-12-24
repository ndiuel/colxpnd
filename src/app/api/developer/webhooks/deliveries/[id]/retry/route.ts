import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  assertSameOrigin,
  requireDeveloperSession,
  requireSessionMerchant,
} from '@/lib/services/developer';
import { retryWebhookDelivery } from '@/lib/services/webhooks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request, context: { params: Promise<{ id: string }> }) => {
  rateLimit(request, 'developer-webhooks-retry', { limit: 30, windowMs: 60_000 });
  assertSameOrigin(request);
  const session = requireDeveloperSession(request);
  const merchant = requireSessionMerchant(session);
  const { id } = await context.params;
  const delivery = await retryWebhookDelivery(merchant.id, id);
  return Response.json({ delivery });
});
