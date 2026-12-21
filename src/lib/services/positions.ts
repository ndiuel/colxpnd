import { getConfig } from '@/lib/config';
import { ApiError } from '@/lib/errors';
import { formatUnits, parseUnits } from '@/lib/amount';
import { loadPortfolio } from '@/lib/stellar/blend';
import { isValidAccountAddress } from '@/lib/stellar/network';
import {
  buildRepayAndWithdrawOperation,
  buildRepayOperation,
  buildWithdrawCollateralOperation,
  prepareOperationTransaction,
} from '@/lib/stellar/adapter';
import { listWalletTransactions } from './transactions';

const MIN_HEALTH_FACTOR = 1.01;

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

export interface RepayPrepareResponse {
  xdr: string;
  hash: string;
  networkPassphrase: string;
  summary: {
    wallet: string;
    repayAmount: string;
    repayAmountRaw: string;
    repayFull: boolean;
    debtBeforeRaw: string;
    debtBefore: string;
    debtAfterRaw: string;
    debtAfter: string;
    withdrawAsset: string | null;
    withdrawAssetSymbol: string | null;
    withdrawAmount: string | null;
    withdrawAmountRaw: string | null;
  };
}

export async function prepareRepay(params: {
  wallet: string;
  amount?: string;
  repayFull?: boolean;
  withdrawAsset?: string;
  withdrawAmount?: string;
}): Promise<RepayPrepareResponse> {
  const { wallet } = params;
  if (!isValidAccountAddress(wallet)) {
    throw new ApiError(400, 'invalid_wallet', 'Connect a valid Stellar wallet.');
  }
  const { data, portfolio } = await loadPortfolio(wallet, { fresh: true });
  const usdc = data.reserves.find((r) => r.isUsdc);
  if (!usdc) throw new ApiError(503, 'usdc_unavailable', 'USDC is not available in this pool.');
  const usdcLiability = portfolio.liabilities.find((l) => l.assetId === usdc.assetId);
  const debtRaw = BigInt(usdcLiability?.liabilitiesRaw ?? '0');
  if (debtRaw <= 0n) {
    throw new ApiError(422, 'no_debt', 'You have no outstanding USDC borrowing to repay.');
  }

  let repayFull = Boolean(params.repayFull) || !params.amount;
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
      throw new ApiError(422, 'amount_exceeds_debt', 'Repayment exceeds your outstanding USDC debt. Choose "Repay full" to close the full balance.');
    }
    if (repayAmountRaw === 0n) throw new ApiError(400, 'invalid_amount', 'Repayment amount must be greater than zero.');
  }

  const usdcBalance = BigInt(portfolio.balances.tokens[usdc.assetId]?.spendableRaw ?? portfolio.balances.usdcBalanceRaw ?? '0');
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

  let withdrawAsset: string | null = null;
  let withdrawAmountRaw: bigint | null = null;
  let withdrawSymbol: string | null = null;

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
    // Projected health after repay + withdrawal.
    const withdrawValueUsd = (Number(withdrawAmountRaw) / 10 ** reserve.decimals) * reserve.priceUsd;
    const newBorrowLimit = portfolio.totals.borrowLimitUsd - withdrawValueUsd * reserve.cFactor;
    const remainingDebtRaw = debtRaw > repayAmountRaw ? debtRaw - repayAmountRaw : 0n;
    const remainingDebtUsd = (Number(remainingDebtRaw) / 10 ** usdc.decimals) * usdc.priceUsd;
    const newEffectiveLiability = usdc.lFactor > 0 ? remainingDebtUsd / usdc.lFactor : 0;
    const projectedHf = newEffectiveLiability > 0 ? newBorrowLimit / newEffectiveLiability : null;
    if (projectedHf !== null && projectedHf < MIN_HEALTH_FACTOR) {
      throw new ApiError(
        422,
        'insufficient_collateral',
        'Repaying this amount and withdrawing that collateral would leave your position unhealthy. Repay more first.',
        { healthFactorAfter: projectedHf },
      );
    }
    withdrawAsset = reserve.assetId;
    withdrawSymbol = reserve.symbol;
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
  const debtAfterRaw = debtRaw > repayAmountRaw ? debtRaw - repayAmountRaw : 0n;
  return {
    xdr: prepared.xdr,
    hash: prepared.hash,
    networkPassphrase: prepared.networkPassphrase,
    summary: {
      wallet,
      repayAmount: formatUnits(repayAmountRaw, usdc.decimals, usdc.decimals),
      repayAmountRaw: repayAmountRaw.toString(),
      repayFull: repayFull || debtAfterRaw === 0n,
      debtBeforeRaw: debtRaw.toString(),
      debtBefore: formatUnits(debtRaw, usdc.decimals, 6),
      debtAfterRaw: debtAfterRaw.toString(),
      debtAfter: formatUnits(debtAfterRaw, usdc.decimals, 6),
      withdrawAsset,
      withdrawAssetSymbol: withdrawSymbol,
      withdrawAmount: withdrawAmountRaw !== null ? formatUnits(withdrawAmountRaw, 7, 7) : null,
      withdrawAmountRaw: withdrawAmountRaw !== null ? withdrawAmountRaw.toString() : null,
    },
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
