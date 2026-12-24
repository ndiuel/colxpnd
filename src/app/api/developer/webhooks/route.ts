import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  assertSameOrigin,
  requireDeveloperSession,
  requireSessionMerchant,
} from '@/lib/services/developer';
import {
  createWebhookEndpoint,
  listWebhookDeliveries,
  listWebhookEndpoints,
} from '@/lib/services/webhooks';
import { createWebhookSchema, parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = apiHandler(async (request) => {
  rateLimit(request, 'developer-webhooks-list', { limit: 120, windowMs: 60_000 });
  const session = requireDeveloperSession(request);
  const merchant = requireSessionMerchant(session);
  return Response.json({
    endpoints: listWebhookEndpoints(merchant.id),
    deliveries: listWebhookDeliveries(merchant.id, 100),
  });
});

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'developer-webhooks-create', { limit: 20, windowMs: 60_000 });
  assertSameOrigin(request);
  const session = requireDeveloperSession(request);
  const merchant = requireSessionMerchant(session);
  const body = await parseJsonBody(request, createWebhookSchema);
  const created = await createWebhookEndpoint(merchant.id, body);
  return Response.json(
    {
      endpoint: {
        id: created.endpoint.id,
        url: created.endpoint.url,
        description: created.endpoint.description,
        active: created.endpoint.active,
        createdAt: created.endpoint.createdAt,
      },
      secret: created.secret,
      note: 'Store this signing secret securely. It is only shown once.',
    },
    { status: 201 },
  );
});
