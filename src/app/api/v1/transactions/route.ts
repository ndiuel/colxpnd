import { corsOptions, publicApiHandler } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import { rateLimit } from '@/lib/rate-limit';
import {
  listWalletTransactions,
  processSignedTransaction,
} from '@/lib/services/transactions';
import { isValidAccountAddress } from '@/lib/stellar/network';
import { parseJsonBody, submitTransactionSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = corsOptions;

export const POST = publicApiHandler(async (request) => {
  rateLimit(request, 'transactions-submit', { limit: 40, windowMs: 60_000 });
  const { signedXdr } = await parseJsonBody(request, submitTransactionSchema);
  const result = await processSignedTransaction(signedXdr);
  return Response.json(result);
});

export const GET = publicApiHandler(async (request) => {
  rateLimit(request, 'transactions-list', { limit: 90, windowMs: 60_000 });
  const wallet = new URL(request.url).searchParams.get('wallet') ?? '';
  if (!isValidAccountAddress(wallet)) {
    throw new ApiError(400, 'invalid_wallet', 'Provide a valid wallet query parameter.');
  }
  return Response.json({ transactions: listWalletTransactions(wallet, 25) });
});
