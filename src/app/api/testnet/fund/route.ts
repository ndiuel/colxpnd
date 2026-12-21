import { z } from 'zod';
import { apiHandler } from '@/lib/api';
import { getConfig } from '@/lib/config';
import { ApiError } from '@/lib/errors';
import { rateLimit } from '@/lib/rate-limit';
import { isValidAccountAddress } from '@/lib/stellar/network';
import { parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ wallet: z.string() });

export const POST = apiHandler(async (request) => {
  const c = getConfig();
  if (!c.isTestnet) throw new ApiError(404, 'not_available', 'Friendbot is only available on testnet.');
  rateLimit(request, 'friendbot', { limit: 6, windowMs: 60_000 });
  const { wallet } = await parseJsonBody(request, bodySchema);
  if (!isValidAccountAddress(wallet)) throw new ApiError(400, 'invalid_wallet', 'Connect a valid Stellar wallet.');

  try {
    const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(wallet)}`, {
      method: 'GET',
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) {
      return Response.json({ funded: true, wallet });
    }
    const text = await res.text().catch(() => '');
    if (/already|exists|op_already_exists/i.test(text)) {
      return Response.json({ funded: true, wallet, alreadyFunded: true });
    }
    throw new ApiError(502, 'friendbot_failed', 'Friendbot could not fund this wallet right now. Try again shortly.', {
      detail: text.slice(0, 300),
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(502, 'friendbot_failed', 'Friendbot is unavailable right now. Try again shortly.');
  }
});
