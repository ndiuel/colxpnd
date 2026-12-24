import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  assertSameOrigin,
  requireDeveloperSession,
} from '@/lib/services/developer';
import {
  createMerchant,
  developerMerchantView,
  listMerchantKeyEvents,
} from '@/lib/services/merchants';
import { developerMerchantCreateSchema, parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'developer-merchant-create', { limit: 12, windowMs: 60_000 });
  assertSameOrigin(request);
  const session = requireDeveloperSession(request);
  const body = await parseJsonBody(request, developerMerchantCreateSchema);
  const { merchant, apiKey } = createMerchant(body.name, session.walletAddress, {
    status: 'pending',
    actorWallet: session.walletAddress,
  });
  return Response.json(
    {
      merchant: developerMerchantView(merchant),
      apiKey,
      keyEvents: listMerchantKeyEvents(merchant.id),
      note: 'Store this API key securely. It is only shown once; COLXPND stores only its HMAC hash.',
    },
    { status: 201 },
  );
});
