import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  assertSameOrigin,
  requireDeveloperSession,
  requireSessionMerchant,
} from '@/lib/services/developer';
import { sendTestWebhookEvent } from '@/lib/services/webhooks';
import { developerWebhookTestSchema, parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'developer-webhooks-test', { limit: 20, windowMs: 60_000 });
  assertSameOrigin(request);
  const session = requireDeveloperSession(request);
  const merchant = requireSessionMerchant(session);
  const body = await parseJsonBody(request, developerWebhookTestSchema);
  const deliveries = await sendTestWebhookEvent(merchant, body.endpointId);
  return Response.json({ deliveries });
});
