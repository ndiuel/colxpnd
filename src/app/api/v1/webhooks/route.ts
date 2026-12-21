import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { authenticateMerchantRequest } from '@/lib/services/merchants';
import {
  createWebhookEndpoint,
  listWebhookDeliveries,
  listWebhookEndpoints,
} from '@/lib/services/webhooks';
import { createWebhookSchema, parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = apiHandler(async (request) => {
  rateLimit(request, 'webhooks-list', { limit: 60, windowMs: 60_000 });
  const merchant = authenticateMerchantRequest(request);
  return Response.json({
    endpoints: listWebhookEndpoints(merchant.id),
    deliveries: listWebhookDeliveries(merchant.id, 50),
  });
});

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'webhooks-create', { limit: 20, windowMs: 60_000 });
  const merchant = authenticateMerchantRequest(request);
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
