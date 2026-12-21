import { eq } from 'drizzle-orm';
import { apiHandler, corsOptions, publicApiHandler } from '@/lib/api';
import { getDb } from '@/lib/db/client';
import { borrowQuotes } from '@/lib/db/schema';
import { ApiError } from '@/lib/errors';
import { rateLimit } from '@/lib/rate-limit';
import { calculateBorrowQuote, getStoredQuote, quoteFromRecord } from '@/lib/services/quotes';
import { loadPortfolio } from '@/lib/stellar/blend';
import { buildQuickBorrowOperation, prepareOperationTransaction } from '@/lib/stellar/adapter';
import { borrowPrepareSchema, parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = corsOptions;

export const POST = publicApiHandler(async (request) => {
  rateLimit(request, 'borrow-prepare', { limit: 30, windowMs: 60_000 });
  const { quoteId } = await parseJsonBody(request, borrowPrepareSchema);
  const row = getStoredQuote(quoteId);

  // Recompute against fresh chain state; quotes never authorize stale terms.
  const loaded = await loadPortfolio(row.wallet, { fresh: true });
  const storedQuote = quoteFromRecord(row);
  const usdc = loaded.data.reserves.find((r) => r.isUsdc);
  if (!loaded.portfolio.balances.usdcTrustline) {
    throw new ApiError(
      422,
      'usdc_trustline_missing',
      'Add a USDC trustline to your wallet before borrowing USDC. You only need to do this once.',
      { quoteId: storedQuote.id },
    );
  }
  const freshQuote = await calculateBorrowQuote(
    {
      wallet: row.wallet,
      collateralAsset: row.collateralAsset,
      collateralAmountRaw: BigInt(row.collateralAmountRaw),
      borrowAmountRaw: BigInt(row.borrowAmountRaw),
    },
    loaded,
  );
  // Keep the stored quote's identity and expiry so the returned quote can be
  // prepared again until it expires; only the computed terms are refreshed.
  const quote = {
    ...freshQuote,
    id: row.id,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
  };
  const operation = buildQuickBorrowOperation({
    user: row.wallet,
    collateralAsset: row.collateralAsset,
    collateralAmountRaw: BigInt(row.collateralAmountRaw),
    borrowAmountRaw: BigInt(row.borrowAmountRaw),
  });
  const prepared = await prepareOperationTransaction(row.wallet, operation);
  getDb().update(borrowQuotes).set({ usedAt: Date.now() }).where(eq(borrowQuotes.id, row.id)).run();
  return Response.json({
    quote,
    xdr: prepared.xdr,
    hash: prepared.hash,
    networkPassphrase: prepared.networkPassphrase,
    usdcAsset: usdc?.assetId ?? null,
    expiresAt: new Date(row.expiresAt).toISOString(),
  });
});
