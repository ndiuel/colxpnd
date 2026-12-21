import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { authenticateMerchantRequest, publicMerchant } from '@/lib/services/merchants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = apiHandler(async (request) => {
  rateLimit(request, 'merchants-me', { limit: 120, windowMs: 60_000 });
  const merchant = authenticateMerchantRequest(request);
  return Response.json({ merchant: publicMerchant(merchant) });
});
