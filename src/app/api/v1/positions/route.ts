import { corsOptions, publicApiHandler } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import { rateLimit } from '@/lib/rate-limit';
import { getPositionsOverview } from '@/lib/services/positions';
import { isValidAccountAddress } from '@/lib/stellar/network';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = corsOptions;

export const GET = publicApiHandler(async (request) => {
  rateLimit(request, 'positions', { limit: 90, windowMs: 60_000 });
  const wallet = new URL(request.url).searchParams.get('wallet') ?? '';
  if (!wallet) throw new ApiError(400, 'wallet_required', 'Provide a wallet query parameter.');
  if (!isValidAccountAddress(wallet)) {
    throw new ApiError(400, 'invalid_wallet', 'Provide a valid Stellar G... wallet address.');
  }
  const overview = await getPositionsOverview(wallet);
  return Response.json(overview);
});
