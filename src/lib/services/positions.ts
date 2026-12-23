import { and, eq, inArray } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db/client';
import { transactions } from '@/lib/db/schema';
import { ApiError } from '@/lib/errors';
import { formatUnits, parseUnits } from '@/lib/amount';
import { loadPortfolio, type FullPortfolioResult, type ReserveSnapshot } from '@/lib/stellar/blend';
import { isValidAccountAddress } from '@/lib/stellar/network';
import {
  buildRepayAndWithdrawOperation,
  buildRepayOperation,
  buildWithdrawCollateralOperation,
  prepareOperationTransaction,
} from '@/lib/stellar/adapter';
import { listWalletTransactions } from './transactions';

const MIN_HEALTH_FACTOR = 1.01;
const WARN_HEALTH_FACTOR = 1.25;
const BORROW_KINDS = ['quick_borrow', 'borrow_and_pay'] as const;
const REPAY_KINDS = ['repay', 'repay_and_withdraw'] as const;

export interface RepayInterestBreakdown {
  principalRaw: string;
  principal: string;
  accruedInterestRaw: string;
  accruedInterest: string;
  repayPrincipalRaw: string;
  repayPrincipal: string;
  repayInterestRaw: string;
  repayInterest: string;
  totalRepayRaw: string;
  totalRepay: string;
  remainingPrincipalRaw: string;
  remainingPrincipal: string;
  remainingAccruedInterestRaw: string;
  remainingAccruedInterest: string;
  borrowApr: number;
  source: 'recorded_activity' | 'current_debt';
}

export interface WithdrawableAsset {
  assetId: string;
  symbol: string;
  decimals: number;
  priceUsd: number;
  collateralFactor: number;
  suppliedRaw: string;
  supplied: string;
  withdrawableRaw: string;
  withdrawable: string;
  withdrawableValueUsd: number;
}

export interface RepaySummary {
  wallet: string;
  repayAmount: string;
  repayAmountRaw: string;
  repayFull: boolean;
  debtBeforeRaw: string;
  debtBefore: string;
  debtAfterRaw: string;
  debtAfter: string;
  principalBeforeRaw: string;
  principalBefore: string;
  accruedInterestBeforeRaw: string;
  accruedInterestBefore: string;
  healthFactorBefore: number | null;
  healthFactorAfter: number | null;
  interest: RepayInterestBreakdown;
  withdrawable: WithdrawableAsset[];
  withdrawAsset: string | null;
  withdrawAssetSymbol: string | null;
  withdrawAmount: string | null;
  withdrawAmountRaw: string | null;
}

export interface RepayPrepareResponse {
  xdr: string;
  hash: string;
  networkPassphrase: string;
  summary: RepaySummary;
}

export interface RepayQuoteResponse {
  summary: RepaySummary;
  warnings: string[];
}

export interface RecordedDebtActivity {
  totalBorrowedRaw: bigint;
  totalRepaidRaw: bigint;
  count: number;
  /** Earliest recorded borrow, used to detect incomplete local history. */
  firstBorrowAt?: number | null;
}

export function computeDebtComposition(
  debtRaw: bigint,
  activity: RecordedDebtActivity,
  meta?: { borrowApr?: number; nowMs?: number; usdcDecimals?: number },
): { principalRaw: bigint; accruedInterestRaw: bigint; source: 'recorded_activity' | 'current_debt' } {
  if (debtRaw <= 0n) {
    return { principalRaw: 0n, accruedInterestRaw: 0n, source: 'recorded_activity' };
  }
  if (activity.count === 0 || activity.totalBorrowedRaw <= 0n) {
    // No COLXPND borrow history for this wallet (for example a position opened
    // directly in Blend). Show current debt as principal rather than inventing
    // an interest split.
    return { principalRaw: debtRaw, accruedInterestRaw: 0n, source: 'current_debt' };
  }
  let principalRaw = activity.totalBorrowedRaw > activity.totalRepaidRaw
    ? activity.totalBorrowedRaw - activity.totalRepaidRaw
    : 0n;
  if (principalRaw > debtRaw) principalRaw = debtRaw;
  const accruedInterestRaw = debtRaw - principalRaw;

  // Recorded activity can be incomplete (for example a wallet borrowed through
  // another deployment or directly in Blend). If the implied interest is far
  // beyond what the reserve APR could accrue since the first recorded borrow,
  // fall back to showing current debt as principal instead of a misleading split.
  if (accruedInterestRaw > 0n && activity.firstBorrowAt && meta?.borrowApr && meta.borrowApr > 0) {
    const nowMs = meta.nowMs ?? Date.now();
    const decimals = meta.usdcDecimals ?? 7;
    const elapsedYears = Math.max(0, nowMs - activity.firstBorrowAt) / (365 * 24 * 60 * 60 * 1000);
    const principal = Number(principalRaw) / 10 ** decimals;
    // Generous 10x buffer plus 1 USDC for variable utilization / APR moves.
    const maxPlausible = principal * (meta.borrowApr / 100) * elapsedYears * 10 + 1;
    const maxPlausibleRaw = BigInt(Math.ceil(maxPlausible * 10 ** decimals));
    if (accruedInterestRaw > principalRaw || accruedInterestRaw > maxPlausibleRaw) {
      return { principalRaw: debtRaw, accruedInterestRaw: 0n, source: 'current_debt' };
    }
  }

  return {
    principalRaw,
    accruedInterestRaw,
    source: 'recorded_activity',
  };
}

export function loadRecordedDebtActivity(wallet: string): RecordedDebtActivity {
  const rows = getDb()
    .select({ kind: transactions.kind, amountRaw: transactions.amountRaw, createdAt: transactions.createdAt })
    .from(transactions)
    .where(
      and(
        eq(transactions.wallet, wallet),
        eq(transactions.status, 'success'),
        inArray(transactions.kind, [...BORROW_KINDS, ...REPAY_KINDS]),
      ),
    )
    .all();
  let totalBorrowedRaw = 0n;
  let totalRepaidRaw = 0n;
  let count = 0;
  let firstBorrowAt: number | null = null;
  for (const row of rows) {
    if (!row.amountRaw) continue;
    let amount: bigint;
    try {
      amount = BigInt(row.amountRaw);
    } catch {
      continue;
    }
    if (amount <= 0n) continue;
    if ((BORROW_KINDS as readonly string[]).includes(row.kind)) {
      totalBorrowedRaw += amount;
      if (firstBorrowAt === null || row.createdAt < firstBorrowAt) firstBorrowAt = row.createdAt;
    } else if ((REPAY_KINDS as readonly string[]).includes(row.kind)) {
      totalRepaidRaw += amount;
    }
    count += 1;
  }
  return { totalBorrowedRaw, totalRepaidRaw, count, firstBorrowAt };
}

export function computeWithdrawableAssets(
  data: FullPortfolioResult['data'],
  portfolio: FullPortfolioResult['portfolio'],
  usdc: ReserveSnapshot,
  debtAfterRaw: bigint,
): WithdrawableAsset[] {
  const debtAfterUsd = (Number(debtAfterRaw) / 10 ** usdc.decimals) * usdc.priceUsd;
  const effectiveLiabilityUsd = usdc.lFactor > 0 ? debtAfterUsd / usdc.lFactor : debtAfterUsd;
  const requiredBorrowLimitUsd = effectiveLiabilityUsd * MIN_HEALTH_FACTOR;
  const excessBorrowLimitUsd = Math.max(0, portfolio.totals.borrowLimitUsd - requiredBorrowLimitUsd);

  return portfolio.collateral.map((slice) => {
    const reserve = data.reserves.find((r) => r.assetId === slice.assetId);
    const suppliedRaw = BigInt(slice.collateralRaw);
    const decimals = reserve?.decimals ?? slice.decimals;
    const priceUsd = reserve?.priceUsd ?? 0;
    const cFactor = reserve?.cFactor ?? slice.cFactor;
    let withdrawableRaw = suppliedRaw;
    if (debtAfterRaw > 0n) {
      if (!reserve || reserve.cFactor <= 0 || priceUsd <= 0) {
        withdrawableRaw = 0n;
      } else {
        const maxUsd = excessBorrowLimitUsd / reserve.cFactor;
        const maxUnits = Math.max(0, maxUsd / priceUsd);
        const maxByLimit = BigInt(Math.floor(maxUnits * 10 ** decimals));
        withdrawableRaw = maxByLimit < suppliedRaw ? maxByLimit : suppliedRaw;
      }
    }
    const withdrawableValueUsd = (Number(withdrawableRaw) / 10 ** decimals) * priceUsd;
    return {
      assetId: slice.assetId,
      symbol: slice.symbol,
      decimals,
      priceUsd,
      collateralFactor: cFactor,
      suppliedRaw: suppliedRaw.toString(),
      supplied: formatUnits(suppliedRaw, decimals, Math.min(decimals, 7)),
      withdrawableRaw: withdrawableRaw.toString(),
      withdrawable: formatUnits(withdrawableRaw, decimals, Math.min(decimals, 7)),
      withdrawableValueUsd,
    };
  });
}

function buildRepaySummary(params: {
  wallet: string;
  data: FullPortfolioResult['data'];
  portfolio: FullPortfolioResult['portfolio'];
  usdc: ReserveSnapshot;
  debtBeforeRaw: bigint;
  repayAmountRaw: bigint;
  repayFullRequested: boolean;
  withdrawAssetId?: string | null;
  withdrawAmountRaw?: bigint | null;
}): RepaySummary {
  const { data, portfolio, usdc, debtBeforeRaw, repayAmountRaw, wallet } = params;
  const activity = loadRecordedDebtActivity(wallet);
  const composition = computeDebtComposition(debtBeforeRaw, activity, {
    borrowApr: usdc.borrowApr,
    usdcDecimals: usdc.decimals,
  });
  const debtAfterRaw = debtBeforeRaw > repayAmountRaw ? debtBeforeRaw - repayAmountRaw : 0n;
  const repayInterestRaw =
    repayAmountRaw < composition.accruedInterestRaw ? repayAmountRaw : composition.accruedInterestRaw;
  const repayPrincipalRaw = repayAmountRaw - repayInterestRaw;
  const remainingPrincipalRaw =
    composition.principalRaw > repayPrincipalRaw ? composition.principalRaw - repayPrincipalRaw : 0n;
  const remainingAccruedRaw =
    composition.accruedInterestRaw > repayInterestRaw
      ? composition.accruedInterestRaw - repayInterestRaw
      : 0n;
  const withdrawable = computeWithdrawableAssets(data, portfolio, usdc, debtAfterRaw);

  let withdrawReserve: ReserveSnapshot | null = null;
  let withdrawAmountRaw: bigint | null = null;
  if (params.withdrawAssetId) {
    withdrawReserve = data.reserves.find((r) => r.assetId === params.withdrawAssetId) ?? null;
    withdrawAmountRaw = params.withdrawAmountRaw ?? null;
  }
  const withdrawValueUsd =
    withdrawReserve && withdrawAmountRaw !== null
      ? (Number(withdrawAmountRaw) / 10 ** withdrawReserve.decimals) * withdrawReserve.priceUsd
      : 0;
  const borrowLimitAfterUsd = withdrawReserve
    ? portfolio.totals.borrowLimitUsd - withdrawValueUsd * withdrawReserve.cFactor
    : portfolio.totals.borrowLimitUsd;
  const debtAfterUsd = (Number(debtAfterRaw) / 10 ** usdc.decimals) * usdc.priceUsd;
  const effectiveLiabilityAfter = usdc.lFactor > 0 ? debtAfterUsd / usdc.lFactor : debtAfterUsd;
  const healthFactorAfter =
    effectiveLiabilityAfter > 0 ? borrowLimitAfterUsd / effectiveLiabilityAfter : null;

  const usdcDecimals = usdc.decimals;
  const withdrawDecimals = withdrawReserve?.decimals ?? 7;

  return {
    wallet,
    repayAmount: formatUnits(repayAmountRaw, usdcDecimals, usdcDecimals),
    repayAmountRaw: repayAmountRaw.toString(),
    repayFull: params.repayFullRequested || debtAfterRaw === 0n,
    debtBeforeRaw: debtBeforeRaw.toString(),
    debtBefore: formatUnits(debtBeforeRaw, usdcDecimals, 6),
    debtAfterRaw: debtAfterRaw.toString(),
    debtAfter: formatUnits(debtAfterRaw, usdcDecimals, 6),
    principalBeforeRaw: composition.principalRaw.toString(),
    principalBefore: formatUnits(composition.principalRaw, usdcDecimals, 6),
    accruedInterestBeforeRaw: composition.accruedInterestRaw.toString(),
    accruedInterestBefore: formatUnits(composition.accruedInterestRaw, usdcDecimals, 6),
    healthFactorBefore: portfolio.totals.healthFactor,
    healthFactorAfter,
    interest: {
      principalRaw: composition.principalRaw.toString(),
      principal: formatUnits(composition.principalRaw, usdcDecimals, 6),
      accruedInterestRaw: composition.accruedInterestRaw.toString(),
      accruedInterest: formatUnits(composition.accruedInterestRaw, usdcDecimals, 6),
      repayPrincipalRaw: repayPrincipalRaw.toString(),
      repayPrincipal: formatUnits(repayPrincipalRaw, usdcDecimals, 6),
      repayInterestRaw: repayInterestRaw.toString(),
      repayInterest: formatUnits(repayInterestRaw, usdcDecimals, 6),
      totalRepayRaw: repayAmountRaw.toString(),
      totalRepay: formatUnits(repayAmountRaw, usdcDecimals, 6),
      remainingPrincipalRaw: remainingPrincipalRaw.toString(),
      remainingPrincipal: formatUnits(remainingPrincipalRaw, usdcDecimals, 6),
      remainingAccruedInterestRaw: remainingAccruedRaw.toString(),
      remainingAccruedInterest: formatUnits(remainingAccruedRaw, usdcDecimals, 6),
      borrowApr: usdc.borrowApr,
      source: composition.source,
    },
    withdrawable,
    withdrawAsset: withdrawReserve?.assetId ?? null,
    withdrawAssetSymbol: withdrawReserve?.symbol ?? null,
    withdrawAmount:
      withdrawAmountRaw !== null ? formatUnits(withdrawAmountRaw, withdrawDecimals, withdrawDecimals) : null,
    withdrawAmountRaw: withdrawAmountRaw !== null ? withdrawAmountRaw.toString() : null,
  };
}

async function resolveRepayInputs(params: {
  wallet: string;
  amount?: string;
  repayFull?: boolean;
}) {
  const { wallet } = params;
  if (!isValidAccountAddress(wallet)) {
    throw new ApiError(400, 'invalid_wallet', 'Connect a valid Stellar wallet.');
  }
  const loaded = await loadPortfolio(wallet, { fresh: true });
  const { data, portfolio } = loaded;
  const usdc = data.reserves.find((r) => r.isUsdc);
  if (!usdc) throw new ApiError(503, 'usdc_unavailable', 'USDC is not available in this pool.');
  const usdcLiability = portfolio.liabilities.find((l) => l.assetId === usdc.assetId);
  const debtRaw = BigInt(usdcLiability?.liabilitiesRaw ?? '0');
  if (debtRaw <= 0n) {
    throw new ApiError(422, 'no_debt', 'You have no outstanding USDC borrowing to repay.');
  }

  const repayFull = Boolean(params.repayFull) || !params.amount;
  let repayAmountRaw: bigint;
  if (repayFull) {
    repayAmountRaw = debtRaw;
  } else {
    try {
      repayAmountRaw = parseUnits(params.amount!, usdc.decimals);
    } catch (err) {
      throw new ApiError(400, 'invalid_amount', err instanceof Error ? err.message : 'Invalid repayment amount.');
    }
    if (repayAmountRaw > debtRaw) {
      throw new ApiError(
        422,
        'amount_exceeds_debt',
        'Repayment exceeds your outstanding USDC debt. Choose "Repay full" to close the full balance.',
      );
    }
    if (repayAmountRaw === 0n) throw new ApiError(400, 'invalid_amount', 'Repayment amount must be greater than zero.');
  }
  return { loaded, data, portfolio, usdc, debtRaw, repayFull, repayAmountRaw };
}

export async function quoteRepay(params: {
  wallet: string;
  amount?: string;
  repayFull?: boolean;
}): Promise<RepayQuoteResponse> {
  const { loaded, data, portfolio, usdc, debtRaw, repayFull, repayAmountRaw } = await resolveRepayInputs(params);
  const summary = buildRepaySummary({
    wallet: params.wallet,
    data,
    portfolio,
    usdc,
    debtBeforeRaw: debtRaw,
    repayAmountRaw,
    repayFullRequested: repayFull,
  });
  const warnings: string[] = [];
  const usdcBalance = BigInt(
    portfolio.balances.tokens[usdc.assetId]?.spendableRaw ?? portfolio.balances.usdcBalanceRaw ?? '0',
  );
  if (usdcBalance < repayAmountRaw) {
    warnings.push(
      portfolio.balances.usdcTrustline
        ? `Your wallet holds ${formatUnits(usdcBalance, usdc.decimals, 4)} USDC; this repayment needs ${formatUnits(repayAmountRaw, usdc.decimals, 4)} USDC.`
        : 'Add a USDC trustline and USDC balance to your wallet before repaying.',
    );
  }
  if (summary.healthFactorAfter !== null && summary.healthFactorAfter < WARN_HEALTH_FACTOR) {
    warnings.push(
      `Health factor after this repayment would be ${summary.healthFactorAfter.toFixed(2)}. Keep it above 1.01 to leave room for interest accrual and price movement.`,
    );
  }
  if (!portfolio.balances.funded) {
    warnings.push('This wallet is not active on testnet yet.');
  }
  void loaded;
  return { summary, warnings };
}

export async function prepareRepay(params: {
  wallet: string;
  amount?: string;
  repayFull?: boolean;
  withdrawAsset?: string;
  withdrawAmount?: string;
}): Promise<RepayPrepareResponse> {
  const { wallet } = params;
  const { loaded, data, portfolio, usdc, debtRaw, repayFull, repayAmountRaw } = await resolveRepayInputs(params);

  const usdcBalance = BigInt(
    portfolio.balances.tokens[usdc.assetId]?.spendableRaw ?? portfolio.balances.usdcBalanceRaw ?? '0',
  );
  if (usdcBalance < repayAmountRaw) {
    throw new ApiError(
      422,
      'insufficient_balance',
      portfolio.balances.usdcTrustline
        ? `Insufficient USDC balance. You have ${formatUnits(usdcBalance, usdc.decimals, 4)} USDC but need ${formatUnits(repayAmountRaw, usdc.decimals, 4)} USDC.`
        : 'Your wallet needs a USDC trustline and USDC balance to repay.',
      { requiredRaw: repayAmountRaw.toString(), availableRaw: usdcBalance.toString() },
    );
  }

  const baseSummary = buildRepaySummary({
    wallet,
    data,
    portfolio,
    usdc,
    debtBeforeRaw: debtRaw,
    repayAmountRaw,
    repayFullRequested: repayFull,
  });

  let withdrawAsset: string | null = null;
  let withdrawAmountRaw: bigint | null = null;
  if (params.withdrawAsset) {
    const reserve = data.reserves.find((r) => r.assetId === params.withdrawAsset);
    if (!reserve) throw new ApiError(422, 'unsupported_asset', 'The selected withdrawal asset is not in this Blend pool.');
    if (!params.withdrawAmount) {
      throw new ApiError(400, 'withdraw_amount_required', 'Enter a collateral amount to withdraw.');
    }
    const collateralSlice = portfolio.collateral.find((p) => p.assetId === reserve.assetId);
    const collateralAvailableRaw = BigInt(collateralSlice?.collateralRaw ?? '0');
    if (collateralAvailableRaw <= 0n) {
      throw new ApiError(422, 'no_collateral', `You have no supplied ${reserve.symbol} collateral to withdraw.`);
    }
    try {
      withdrawAmountRaw = parseUnits(params.withdrawAmount, reserve.decimals);
    } catch (err) {
      throw new ApiError(400, 'invalid_amount', err instanceof Error ? err.message : 'Invalid withdrawal amount.');
    }
    if (withdrawAmountRaw <= 0n) throw new ApiError(400, 'invalid_amount', 'Withdrawal amount must be greater than zero.');
    if (withdrawAmountRaw > collateralAvailableRaw) {
      throw new ApiError(
        422,
        'insufficient_collateral',
        `You only have ${formatUnits(collateralAvailableRaw, reserve.decimals, 6)} ${reserve.symbol} supplied as collateral.`,
      );
    }
    const withdrawable = baseSummary.withdrawable.find((w) => w.assetId === reserve.assetId);
    const maxWithdrawableRaw = BigInt(withdrawable?.withdrawableRaw ?? '0');
    if (withdrawAmountRaw > maxWithdrawableRaw) {
      throw new ApiError(
        422,
        'insufficient_collateral',
        `After repaying ${formatUnits(repayAmountRaw, usdc.decimals, 4)} USDC, you can withdraw at most ${formatUnits(maxWithdrawableRaw, reserve.decimals, Math.min(reserve.decimals, 6))} ${reserve.symbol} while keeping your remaining debt collateralized (health factor ≥ ${MIN_HEALTH_FACTOR.toFixed(2)}). Repay more first or withdraw a smaller amount.`,
        {
          maxWithdrawableRaw: maxWithdrawableRaw.toString(),
          maxWithdrawable: formatUnits(maxWithdrawableRaw, reserve.decimals, Math.min(reserve.decimals, 6)),
          remainingDebtRaw: baseSummary.debtAfterRaw,
        },
      );
    }
    withdrawAsset = reserve.assetId;
  }

  const summary = buildRepaySummary({
    wallet,
    data,
    portfolio,
    usdc,
    debtBeforeRaw: debtRaw,
    repayAmountRaw,
    repayFullRequested: repayFull,
    withdrawAssetId: withdrawAsset,
    withdrawAmountRaw,
  });
  if (summary.healthFactorAfter !== null && summary.healthFactorAfter < MIN_HEALTH_FACTOR) {
    throw new ApiError(
      422,
      'insufficient_collateral',
      'Repaying this amount and withdrawing that collateral would leave your position unhealthy. Repay more first.',
      { healthFactorAfter: summary.healthFactorAfter },
    );
  }

  const operation = withdrawAsset && withdrawAmountRaw
    ? buildRepayAndWithdrawOperation({
        user: wallet,
        repayAmountRaw,
        asset: withdrawAsset,
        withdrawAmountRaw,
      })
    : buildRepayOperation({ user: wallet, amountRaw: repayAmountRaw });

  const prepared = await prepareOperationTransaction(wallet, operation);
  void loaded;
  return {
    xdr: prepared.xdr,
    hash: prepared.hash,
    networkPassphrase: prepared.networkPassphrase,
    summary,
  };
}

export async function getPositionsOverview(wallet: string) {
  if (!isValidAccountAddress(wallet)) {
    throw new ApiError(400, 'invalid_wallet', 'Provide a valid Stellar G... wallet address.');
  }
  const c = getConfig();
  const { data, portfolio } = await loadPortfolio(wallet, { fresh: true });
  const warnings: string[] = [];
  const hf = portfolio.totals.healthFactor;
  if (hf !== null && hf < 1.25) {
    warnings.push('Your health factor is close to the liquidation threshold. Consider repaying debt or adding collateral.');
  }
  if (!portfolio.balances.funded) {
    warnings.push(
      c.isTestnet
        ? 'This wallet is not active on testnet yet. Fund it with Friendbird/Friendbot to start.'
        : 'This Stellar account is not active yet.',
    );
  }
  return {
    wallet,
    network: {
      name: c.network,
      passphrase: c.networkPassphrase,
      rpcUrl: c.rpcUrl,
      horizonUrl: c.horizonUrl,
      explorerBaseUrl: c.explorerBaseUrl,
    },
    contracts: {
      pool: c.poolAddress,
      usdc: c.usdcAddress,
      adapter: c.adapterAddress,
    },
    pool: {
      id: c.poolAddress,
      name: data.poolName,
      status: data.poolStatus,
      oracle: data.oracleAddress,
      usdcAvailableLiquidity: data.reserves.find((r) => r.isUsdc)?.availableLiquidity ?? 0,
      usdcBorrowApr: data.reserves.find((r) => r.isUsdc)?.borrowApr ?? 0,
      usdcSupplyApr: data.reserves.find((r) => r.isUsdc)?.supplyApr ?? 0,
    },
    balances: portfolio.balances,
    collateral: portfolio.collateral,
    liabilities: portfolio.liabilities,
    supply: portfolio.supply,
    totals: portfolio.totals,
    supportedCollateral: data.reserves
      .filter((r) => r.enabled && r.cFactor > 0)
      .map((r) => {
        const tb = portfolio.balances.tokens[r.assetId];
        return {
          assetId: r.assetId,
          symbol: r.symbol,
          name: r.name,
          decimals: r.decimals,
          cFactor: r.cFactor,
          lFactor: r.lFactor,
          priceUsd: r.priceUsd,
          borrowApr: r.borrowApr,
          supplyApr: r.supplyApr,
          priceStale: r.priceStale,
          walletBalance: tb ? formatUnits(BigInt(tb.spendableRaw), r.decimals, Math.min(r.decimals, 6)) : '0',
          walletBalanceRaw: tb?.spendableRaw ?? '0',
          hasTrustline: tb?.trustline ?? false,
          isUsdc: r.isUsdc,
        };
      }),
    reserves: data.reserves.map((r) => ({
      assetId: r.assetId,
      symbol: r.symbol,
      name: r.name,
      decimals: r.decimals,
      cFactor: r.cFactor,
      lFactor: r.lFactor,
      priceUsd: r.priceUsd,
      borrowApr: r.borrowApr,
      supplyApr: r.supplyApr,
      availableLiquidity: r.availableLiquidity,
      totalSupply: r.totalSupply,
      totalLiabilities: r.totalLiabilities,
      utilization: r.utilization,
      maxUtil: r.maxUtil,
      isUsdc: r.isUsdc,
      enabled: r.enabled,
      priceStale: r.priceStale,
    })),
    recentTransactions: listWalletTransactions(wallet, 15),
    warnings,
    refreshedAt: new Date().toISOString(),
  };
}

export async function prepareWithdraw(params: {
  wallet: string;
  asset: string;
  amount: string;
}): Promise<{ xdr: string; hash: string; networkPassphrase: string; asset: string; symbol: string; amount: string; amountRaw: string }> {
  const { wallet } = params;
  if (!isValidAccountAddress(wallet)) {
    throw new ApiError(400, 'invalid_wallet', 'Connect a valid Stellar wallet.');
  }
  const { data, portfolio } = await loadPortfolio(wallet, { fresh: true });
  const reserve = data.reserves.find((r) => r.assetId === params.asset);
  if (!reserve) throw new ApiError(422, 'unsupported_asset', 'This asset is not in the Blend pool.');
  const slice = portfolio.collateral.find((c) => c.assetId === reserve.assetId);
  const availableRaw = BigInt(slice?.collateralRaw ?? '0');
  if (availableRaw <= 0n) {
    throw new ApiError(422, 'no_collateral', `You have no supplied ${reserve.symbol} collateral to withdraw.`);
  }
  let amountRaw: bigint;
  try {
    amountRaw = parseUnits(params.amount, reserve.decimals);
  } catch (err) {
    throw new ApiError(400, 'invalid_amount', err instanceof Error ? err.message : 'Invalid amount.');
  }
  if (amountRaw <= 0n) throw new ApiError(400, 'invalid_amount', 'Amount must be greater than zero.');
  if (amountRaw > availableRaw) {
    throw new ApiError(
      422,
      'insufficient_collateral',
      `You only have ${formatUnits(availableRaw, reserve.decimals, 6)} ${reserve.symbol} supplied as collateral.`,
    );
  }
  const withdrawValueUsd = (Number(amountRaw) / 10 ** reserve.decimals) * reserve.priceUsd;
  const newBorrowLimit = portfolio.totals.borrowLimitUsd - withdrawValueUsd * reserve.cFactor;
  const effectiveLiability = portfolio.totals.effectiveLiabilityUsd;
  const projectedHf = effectiveLiability > 0 ? newBorrowLimit / effectiveLiability : null;
  if (projectedHf !== null && projectedHf < MIN_HEALTH_FACTOR) {
    throw new ApiError(
      422,
      'insufficient_collateral',
      'Withdrawing this collateral would leave your position unhealthy. Repay more of your USDC debt first.',
      { healthFactorAfter: projectedHf },
    );
  }

  const operation = buildWithdrawCollateralOperation({
    user: wallet,
    asset: reserve.assetId,
    amountRaw,
  });
  const prepared = await prepareOperationTransaction(wallet, operation);
  return {
    xdr: prepared.xdr,
    hash: prepared.hash,
    networkPassphrase: prepared.networkPassphrase,
    asset: reserve.assetId,
    symbol: reserve.symbol,
    amount: formatUnits(amountRaw, reserve.decimals, reserve.decimals),
    amountRaw: amountRaw.toString(),
  };
}
