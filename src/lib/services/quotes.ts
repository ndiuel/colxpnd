import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { borrowQuotes } from '@/lib/db/schema';
import { ApiError } from '@/lib/errors';
import { formatUnits, parseUnits } from '@/lib/amount';
import {
  loadPortfolio,
  type FullPortfolioResult,
  type ReserveSnapshot,
} from '@/lib/stellar/blend';
import { isValidAccountAddress } from '@/lib/stellar/network';

export interface BorrowQuote {
  id: string;
  wallet: string;
  collateral: {
    asset: string;
    symbol: string;
    name: string;
    decimals: number;
    amount: string;
    amountRaw: string;
    walletBalance: string;
    walletBalanceRaw: string;
    priceUsd: number;
    collateralFactor: number;
    valueUsd: number;
  };
  borrow: {
    asset: string;
    symbol: string;
    decimals: number;
    amount: string;
    amountRaw: string;
    priceUsd: number;
    liabilityFactor: number;
    borrowApr: number;
    dailyInterestUsd: number;
    availableLiquidity: number;
    maxBorrowableNow: number;
  };
  position: {
    collateralValueUsdBefore: number;
    liabilityValueUsdBefore: number;
    borrowLimitUsdBefore: number;
    healthFactorBefore: number | null;
    borrowingCapacityUsdcBefore: number;
    existingCollateralValueUsd: number;
    existingLiabilityValueUsd: number;
    collateralValueUsdAfter: number;
    liabilityValueUsdAfter: number;
    borrowLimitUsdAfter: number;
    healthFactorAfter: number | null;
    borrowingCapacityUsdcAfter: number;
  };
  requiresUsdcTrustline: boolean;
  warnings: string[];
  expiresAt: number;
  createdAt: number;
}

export interface QuoteRawParams {
  wallet: string;
  collateralAsset: string;
  collateralAmountRaw: bigint;
  borrowAmountRaw: bigint;
}

const QUOTE_TTL_MS = 2 * 60 * 1000;
const MIN_HEALTH_FACTOR = 1.01;
const WARN_HEALTH_FACTOR = 1.25;

export async function calculateBorrowQuote(
  params: QuoteRawParams,
  loaded?: FullPortfolioResult,
): Promise<BorrowQuote> {
  const { wallet, collateralAsset, collateralAmountRaw, borrowAmountRaw } = params;
  if (!isValidAccountAddress(wallet)) {
    throw new ApiError(400, 'invalid_wallet', 'Provide a valid Stellar G... wallet address.');
  }
  if (collateralAmountRaw < 0n) {
    throw new ApiError(400, 'invalid_amount', 'Collateral amount cannot be negative.');
  }
  if (borrowAmountRaw <= 0n) {
    throw new ApiError(400, 'invalid_amount', 'Borrow amount must be greater than zero.');
  }

  const { data, portfolio } = loaded ?? (await loadPortfolio(wallet, { fresh: true }));
  const collateralReserve = data.reserves.find((r) => r.assetId === collateralAsset);
  if (!collateralReserve) {
    throw new ApiError(422, 'unsupported_collateral', 'This asset is not supported by the selected Blend pool.');
  }
  if (!collateralReserve.enabled || collateralReserve.cFactor <= 0) {
    throw new ApiError(422, 'unsupported_collateral', `${collateralReserve.symbol} cannot be used as collateral in this pool.`);
  }
  const usdc = data.reserves.find((r) => r.isUsdc);
  if (!usdc || !usdc.enabled || usdc.lFactor <= 0) {
    throw new ApiError(503, 'usdc_unavailable', 'USDC borrowing is not available in the selected pool.');
  }
  if (data.poolStatus > 1) {
    throw new ApiError(503, 'pool_inactive', 'The Blend pool is not currently accepting borrows.');
  }
  if (collateralReserve.priceStale || usdc.priceStale || collateralReserve.priceUsd <= 0 || usdc.priceUsd <= 0) {
    throw new ApiError(503, 'oracle_unavailable', 'The pool oracle is stale or unavailable. Try again shortly.');
  }

  const collateralDecimals = collateralReserve.decimals;
  const borrowDecimals = usdc.decimals;
  const collateralAmount = Number(collateralAmountRaw) / 10 ** collateralDecimals;
  const borrowAmount = Number(borrowAmountRaw) / 10 ** borrowDecimals;

  const tokenBalance = portfolio.balances.tokens[collateralAsset];
  const walletBalanceRaw = BigInt(tokenBalance?.spendableRaw ?? '0');
  const walletBalance = Number(walletBalanceRaw) / 10 ** collateralDecimals;
  if (collateralAmountRaw > walletBalanceRaw) {
    throw new ApiError(
      422,
      'insufficient_balance',
      tokenBalance?.trustline === false
        ? `Your wallet has no ${collateralReserve.symbol} trustline or balance. Add ${collateralReserve.symbol} to your wallet first.`
        : `Insufficient ${collateralReserve.symbol} balance. You have ${formatUnits(walletBalanceRaw, collateralDecimals, 4)} ${collateralReserve.symbol} available.`,
      { availableRaw: walletBalanceRaw.toString() },
    );
  }

  // Effective liquidity constrained by Blend's max utilization for USDC.
  const maxByUtil = Math.max(0, usdc.totalSupply * usdc.maxUtil - usdc.totalLiabilities);
  const maxBorrowableNow = Math.max(0, Math.min(usdc.availableLiquidity, maxByUtil));
  if (borrowAmount > maxBorrowableNow * 0.9999) {
    throw new ApiError(
      422,
      'insufficient_liquidity',
      `Only ${maxBorrowableNow.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDC can currently be borrowed from this pool. Try a smaller amount.`,
      { maxBorrowableNow },
    );
  }

  const existing = portfolio.totals;
  const collateralValueAdded = collateralAmount * collateralReserve.priceUsd;
  const borrowValueAdded = borrowAmount * usdc.priceUsd;

  const collateralValueUsdAfter = existing.collateralValueUsd + collateralValueAdded;
  const borrowLimitUsdAfter = existing.borrowLimitUsd + collateralValueAdded * collateralReserve.cFactor;
  const effectiveLiabilityAfter =
    existing.effectiveLiabilityUsd + borrowValueAdded / usdc.lFactor;
  const liabilityValueUsdAfter = existing.liabilityValueUsd + borrowValueAdded;
  const healthFactorAfter =
    effectiveLiabilityAfter > 0 ? borrowLimitUsdAfter / effectiveLiabilityAfter : null;

  if (borrowLimitUsdAfter <= 0) {
    throw new ApiError(
      422,
      'insufficient_collateral',
      'Supply eligible collateral to borrow USDC. You can supply collateral in the same transaction.',
    );
  }
  if (healthFactorAfter !== null && healthFactorAfter < MIN_HEALTH_FACTOR) {
    throw new ApiError(
      422,
      'insufficient_collateral',
      'Not enough collateral for this borrow. Add more collateral or reduce the USDC amount.',
      { healthFactorAfter },
    );
  }

  const excessAfter = Math.max(0, borrowLimitUsdAfter - effectiveLiabilityAfter);
  const borrowingCapacityAfter = (excessAfter * usdc.lFactor) / usdc.priceUsd;
  const warnings: string[] = [];
  if (healthFactorAfter !== null && healthFactorAfter < WARN_HEALTH_FACTOR) {
    warnings.push(
      `Health factor after this borrow would be ${healthFactorAfter.toFixed(2)}. A liquidation can occur if it falls below 1.00.`,
    );
  }
  if (!portfolio.balances.usdcTrustline && collateralAsset !== usdc.assetId) {
    warnings.push('Add a USDC trustline to your wallet before receiving borrowed USDC.');
  }
  if (collateralReserve.lFactor > 0 && collateralReserve.cFactor < 0.8) {
    warnings.push(`${collateralReserve.symbol} has a lower collateral factor (${(collateralReserve.cFactor * 100).toFixed(0)}%), so it supports less borrowing power.`);
  }

  const now = Date.now();
  return {
    id: `qt_${crypto.randomBytes(12).toString('hex')}`,
    wallet,
    collateral: {
      asset: collateralAsset,
      symbol: collateralReserve.symbol,
      name: collateralReserve.name,
      decimals: collateralDecimals,
      amount: formatUnits(collateralAmountRaw, collateralDecimals, collateralDecimals),
      amountRaw: collateralAmountRaw.toString(),
      walletBalance: formatUnits(walletBalanceRaw, collateralDecimals, Math.min(collateralDecimals, 6)),
      walletBalanceRaw: walletBalanceRaw.toString(),
      priceUsd: collateralReserve.priceUsd,
      collateralFactor: collateralReserve.cFactor,
      valueUsd: collateralValueAdded,
    },
    borrow: {
      asset: usdc.assetId,
      symbol: usdc.symbol,
      decimals: borrowDecimals,
      amount: formatUnits(borrowAmountRaw, borrowDecimals, borrowDecimals),
      amountRaw: borrowAmountRaw.toString(),
      priceUsd: usdc.priceUsd,
      liabilityFactor: usdc.lFactor,
      borrowApr: usdc.borrowApr,
      dailyInterestUsd: (borrowValueAdded * (usdc.borrowApr / 100)) / 365,
      availableLiquidity: usdc.availableLiquidity,
      maxBorrowableNow,
    },
    position: {
      collateralValueUsdBefore: existing.collateralValueUsd,
      liabilityValueUsdBefore: existing.liabilityValueUsd,
      borrowLimitUsdBefore: existing.borrowLimitUsd,
      healthFactorBefore: existing.healthFactor,
      borrowingCapacityUsdcBefore: existing.borrowingCapacityUsdc,
      existingCollateralValueUsd: existing.collateralValueUsd,
      existingLiabilityValueUsd: existing.liabilityValueUsd,
      collateralValueUsdAfter,
      liabilityValueUsdAfter,
      borrowLimitUsdAfter,
      healthFactorAfter,
      borrowingCapacityUsdcAfter: borrowingCapacityAfter,
    },
    requiresUsdcTrustline: !portfolio.balances.usdcTrustline,
    warnings,
    expiresAt: now + QUOTE_TTL_MS,
    createdAt: now,
  };
}

function toStoredQuote(quote: BorrowQuote) {
  return {
    id: quote.id,
    wallet: quote.wallet,
    collateralAsset: quote.collateral.asset,
    collateralAmountRaw: quote.collateral.amountRaw,
    borrowAmountRaw: quote.borrow.amountRaw,
    snapshot: JSON.stringify(quote),
    expiresAt: quote.expiresAt,
    createdAt: quote.createdAt,
  };
}

export async function createStoredQuote(input: {
  wallet: string;
  collateralAsset: string;
  collateralAmount: string;
  borrowAmount: string;
}): Promise<BorrowQuote> {
  const combined = await loadPortfolio(input.wallet, { fresh: true });
  const collateralReserve = combined.data.reserves.find((r) => r.assetId === input.collateralAsset);
  if (!collateralReserve) {
    throw new ApiError(422, 'unsupported_collateral', 'This asset is not supported by the selected Blend pool.');
  }
  const usdc = combined.data.reserves.find((r) => r.isUsdc);
  if (!usdc) throw new ApiError(503, 'usdc_unavailable', 'USDC is not available in this pool.');
  let collateralAmountRaw: bigint;
  let borrowAmountRaw: bigint;
  try {
    collateralAmountRaw = input.collateralAmount ? parseUnits(input.collateralAmount, collateralReserve.decimals) : 0n;
    borrowAmountRaw = parseUnits(input.borrowAmount, usdc.decimals);
  } catch (err) {
    throw new ApiError(400, 'invalid_amount', err instanceof Error ? err.message : 'Invalid amount.');
  }
  const quote = await calculateBorrowQuote(
    {
      wallet: input.wallet,
      collateralAsset: input.collateralAsset,
      collateralAmountRaw,
      borrowAmountRaw,
    },
    combined,
  );
  getDb().insert(borrowQuotes).values(toStoredQuote(quote)).run();
  return quote;
}

export function getStoredQuote(id: string) {
  if (!/^qt_[a-f0-9]+$/.test(id)) throw new ApiError(400, 'invalid_quote', 'Invalid quote id.');
  const row = getDb().select().from(borrowQuotes).where(eq(borrowQuotes.id, id)).get();
  if (!row) throw new ApiError(404, 'quote_not_found', 'Quote not found or has expired.');
  if (row.expiresAt < Date.now()) {
    throw new ApiError(410, 'quote_expired', 'This quote has expired. Request a fresh quote.');
  }
  return row;
}

export function quoteFromRecord(row: typeof borrowQuotes.$inferSelect): BorrowQuote {
  return JSON.parse(row.snapshot) as BorrowQuote;
}

export function reserveSymbol(reserve: ReserveSnapshot): string {
  return reserve.symbol;
}
