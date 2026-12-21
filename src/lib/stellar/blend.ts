import {
  PoolUser,
  PoolV2,
  Positions as BlendPositions,
  TokenMetadata,
} from '@blend-capital/blend-sdk';
import { Asset } from '@stellar/stellar-sdk';
import { getConfig } from '@/lib/config';
import { ApiError } from '@/lib/errors';
import { getBlendNetwork, getHorizonServer } from './network';

const SCALAR_7 = 10_000_000;
const XLM_SAC_TESTNET = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';

export interface ReserveSnapshot {
  assetId: string;
  symbol: string;
  name: string;
  decimals: number;
  classicCode: string | null;
  classicIssuer: string | null;
  index: number;
  enabled: boolean;
  cFactor: number;
  lFactor: number;
  maxUtil: number;
  priceUsd: number;
  priceRaw: string;
  priceTimestamp: number;
  priceStale: boolean;
  totalSupplyRaw: string;
  totalLiabilitiesRaw: string;
  availableLiquidityRaw: string;
  availableLiquidity: number;
  totalSupply: number;
  totalLiabilities: number;
  utilization: number;
  borrowApr: number;
  supplyApr: number;
  isUsdc: boolean;
}

export interface PositionSlice {
  assetId: string;
  symbol: string;
  name: string;
  decimals: number;
  collateralRaw: string;
  collateral: number;
  supplyRaw: string;
  supply: number;
  liabilitiesRaw: string;
  liabilities: number;
  collateralValueUsd: number;
  liabilityValueUsd: number;
  supplyValueUsd: number;
  cFactor: number;
  lFactor: number;
  borrowApr: number;
  supplyApr: number;
}

export interface PortfolioTotals {
  collateralValueUsd: number;
  borrowLimitUsd: number;
  liabilityValueUsd: number;
  effectiveLiabilityUsd: number;
  healthFactor: number | null;
  borrowingCapacityUsd: number;
  borrowingCapacityUsdc: number;
  ltv: number | null;
}

export interface TokenBalance {
  trustline: boolean;
  balanceRaw: string;
  balance: number;
  spendableRaw: string;
  spendable: number;
}

export interface WalletBalances {
  funded: boolean;
  xlmBalanceRaw: string;
  xlmBalance: number;
  xlmSpendableRaw: string;
  xlmSpendable: number;
  usdcTrustline: boolean;
  usdcBalanceRaw: string;
  usdcBalance: number;
  /** Keyed by asset contract address. */
  tokens: Record<string, TokenBalance>;
}

export interface Portfolio {
  wallet: string;
  balances: WalletBalances;
  collateral: PositionSlice[];
  liabilities: PositionSlice[];
  supply: PositionSlice[];
  totals: PortfolioTotals;
}

interface PoolData {
  pool: PoolV2;
  reserves: ReserveSnapshot[];
  loadedAt: number;
  poolName: string;
  poolStatus: number;
  oracleAddress: string;
}

interface TokenMetaInfo {
  symbol: string;
  name: string;
  decimals: number;
  classicCode: string | null;
  classicIssuer: string | null;
}

let poolCache: PoolData | null = null;
const metadataCache = new Map<string, TokenMetaInfo>();
const PRICE_STALE_SECONDS = 3600;

function normalizeMetadata(assetId: string, meta: TokenMetadata): TokenMetaInfo {
  const c = getConfig();
  const upper = (meta.symbol || '').trim();
  const upperName = (meta.name || '').trim();
  const native = Boolean(meta.asset?.isNative());
  const classicCode = meta.asset ? (native ? 'XLM' : meta.asset.getCode()) : null;
  const classicIssuer = meta.asset && !native ? meta.asset.getIssuer() : null;
  if (assetId === c.usdcAddress) {
    return {
      symbol: 'USDC',
      name: upperName || 'USD Coin (Blend testnet)',
      decimals: meta.decimals ?? 7,
      classicCode: classicCode || 'USDC',
      classicIssuer: classicIssuer || c.usdcIssuer,
    };
  }
  if (assetId === XLM_SAC_TESTNET || upper.toLowerCase() === 'native' || native || /stellar lumens/i.test(upperName)) {
    return {
      symbol: 'XLM',
      name: 'Stellar',
      decimals: meta.decimals ?? 7,
      classicCode: 'XLM',
      classicIssuer: null,
    };
  }
  const symbol = upper && upper.toLowerCase() !== 'native' ? upper : classicCode || 'ASSET';
  return {
    symbol,
    name: upperName || symbol,
    decimals: meta.decimals ?? 7,
    classicCode: classicCode ?? null,
    classicIssuer: classicIssuer ?? null,
  };
}

async function loadTokenMetadata(assetId: string): Promise<TokenMetaInfo> {
  const cached = metadataCache.get(assetId);
  if (cached) return cached;
  try {
    const meta = await TokenMetadata.load(getBlendNetwork(), assetId);
    const normalized = normalizeMetadata(assetId, meta);
    metadataCache.set(assetId, normalized);
    return normalized;
  } catch {
    const c = getConfig();
    const fallback: TokenMetaInfo = {
      symbol: assetId === c.usdcAddress ? 'USDC' : assetId === XLM_SAC_TESTNET ? 'XLM' : `${assetId.slice(0, 4)}…`,
      name: assetId === c.usdcAddress ? 'USD Coin (Blend testnet)' : 'Pool asset',
      decimals: 7,
      classicCode: assetId === c.usdcAddress ? 'USDC' : assetId === XLM_SAC_TESTNET ? 'XLM' : null,
      classicIssuer: assetId === c.usdcAddress ? c.usdcIssuer : null,
    };
    metadataCache.set(assetId, fallback);
    return fallback;
  }
}

export async function loadPoolData(options?: { fresh?: boolean }): Promise<PoolData> {
  const now = Date.now();
  if (!options?.fresh && poolCache && now - poolCache.loadedAt < 6_000) {
    return poolCache;
  }
  const c = getConfig();
  let pool: PoolV2;
  try {
    pool = await PoolV2.load(getBlendNetwork(), c.poolAddress);
  } catch (err) {
    throw new ApiError(502, 'pool_unavailable', 'Unable to load the Blend pool from Stellar RPC.', {
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  const oracle = await pool.loadOracle();
  const decimals = oracle.decimals || 7;
  const nowSeconds = Math.floor(Date.now() / 1000);

  const reserveEntries = Array.from(pool.reserves.entries());
  const metadata = await Promise.all(reserveEntries.map(([assetId]) => loadTokenMetadata(assetId)));

  const reserves: ReserveSnapshot[] = reserveEntries.map(([assetId, reserve], i) => {
    const meta = metadata[i];
    const priceData = oracle.prices.get(assetId);
    const priceRaw = priceData ? BigInt(priceData.price) : 0n;
    const priceUsd = Number(priceRaw) / 10 ** decimals;
    const priceTimestamp = priceData?.timestamp ?? 0;
    const totalSupplyRaw = BigInt(reserve.totalSupply());
    const totalLiabilitiesRaw = BigInt(reserve.totalLiabilities());
    const availableLiquidityRaw =
      totalSupplyRaw > totalLiabilitiesRaw ? totalSupplyRaw - totalLiabilitiesRaw : 0n;
    return {
      assetId,
      symbol: meta.symbol,
      name: meta.name,
      decimals: reserve.config.decimals ?? meta.decimals,
      classicCode: meta.classicCode,
      classicIssuer: meta.classicIssuer,
      index: reserve.config.index,
      enabled: (reserve.config as unknown as { enabled?: boolean }).enabled !== false,
      cFactor: reserve.config.c_factor / SCALAR_7,
      lFactor: reserve.config.l_factor / SCALAR_7,
      maxUtil: reserve.config.max_util / SCALAR_7,
      priceUsd,
      priceRaw: priceRaw.toString(),
      priceTimestamp,
      priceStale: priceTimestamp <= 0 || nowSeconds - priceTimestamp > PRICE_STALE_SECONDS,
      totalSupplyRaw: totalSupplyRaw.toString(),
      totalLiabilitiesRaw: totalLiabilitiesRaw.toString(),
      availableLiquidityRaw: availableLiquidityRaw.toString(),
      availableLiquidity: Number(availableLiquidityRaw) / 10 ** reserve.config.decimals,
      totalSupply: Number(totalSupplyRaw) / 10 ** reserve.config.decimals,
      totalLiabilities: Number(totalLiabilitiesRaw) / 10 ** reserve.config.decimals,
      utilization: reserve.getUtilizationFloat(),
      borrowApr: reserve.borrowApr,
      supplyApr: reserve.supplyApr,
      isUsdc: assetId === c.usdcAddress,
    };
  });

  const data: PoolData = {
    pool,
    reserves,
    loadedAt: now,
    poolName: pool.metadata.name,
    poolStatus: pool.metadata.status,
    oracleAddress: pool.metadata.oracle,
  };
  poolCache = data;
  return data;
}

function getReserveObject(pool: PoolV2, assetId: string) {
  const reserve = pool.reserves.get(assetId);
  if (!reserve) return null;
  return reserve;
}

export async function loadWalletBalances(
  wallet: string,
  reserves?: ReserveSnapshot[],
): Promise<WalletBalances> {
  const c = getConfig();
  const knownReserves = reserves ?? poolCache?.reserves ?? [];
  const empty: WalletBalances = {
    funded: false,
    xlmBalanceRaw: '0',
    xlmBalance: 0,
    xlmSpendableRaw: '0',
    xlmSpendable: 0,
    usdcTrustline: false,
    usdcBalanceRaw: '0',
    usdcBalance: 0,
    tokens: {},
  };
  try {
    const account = await getHorizonServer().loadAccount(wallet);
    let xlmRaw = 0n;
    const reserveForSubentries = BigInt(100_00000) + BigInt(account.subentry_count || 0) * 50_00000n;
    const feeBuffer = 100_00000n; // keep 1 XLM for fees
    for (const balance of account.balances) {
      if (balance.asset_type === 'native') {
        xlmRaw = parseBalanceString(balance.balance);
      }
    }
    const xlmSpendable = xlmRaw > reserveForSubentries + feeBuffer ? xlmRaw - reserveForSubentries - feeBuffer : 0n;

    const tokens: Record<string, TokenBalance> = {};
    let usdcTrustline = false;
    let usdcRaw = 0n;

    for (const reserve of knownReserves) {
      if (reserve.assetId === XLM_SAC_TESTNET || reserve.classicCode === 'XLM') {
        tokens[reserve.assetId] = {
          trustline: true,
          balanceRaw: xlmRaw.toString(),
          balance: Number(xlmRaw) / 1e7,
          spendableRaw: xlmSpendable.toString(),
          spendable: Number(xlmSpendable) / 1e7,
        };
        continue;
      }
      let raw = 0n;
      let hasTrustline = false;
      if (reserve.classicCode && reserve.classicIssuer) {
        for (const balance of account.balances) {
          if (
            balance.asset_type !== 'native' &&
            balance.asset_type !== 'liquidity_pool_shares' &&
            'asset_code' in balance &&
            balance.asset_code === reserve.classicCode &&
            balance.asset_issuer === reserve.classicIssuer
          ) {
            hasTrustline = true;
            raw = parseBalanceString(balance.balance);
            break;
          }
        }
      }
      const decimals = reserve.decimals;
      tokens[reserve.assetId] = {
        trustline: hasTrustline,
        balanceRaw: raw.toString(),
        balance: Number(raw) / 10 ** decimals,
        spendableRaw: raw.toString(),
        spendable: Number(raw) / 10 ** decimals,
      };
      if (reserve.isUsdc) {
        usdcTrustline = hasTrustline;
        usdcRaw = raw;
      }
    }

    // Guarantee USDC is present even when reserve metadata is unavailable.
    if (!knownReserves.some((r) => r.isUsdc) && c.usdcAddress) {
      for (const balance of account.balances) {
        if (
          balance.asset_type !== 'native' &&
          balance.asset_type !== 'liquidity_pool_shares' &&
          'asset_code' in balance &&
          balance.asset_code === 'USDC' &&
          balance.asset_issuer === c.usdcIssuer
        ) {
          usdcTrustline = true;
          usdcRaw = parseBalanceString(balance.balance);
          break;
        }
      }
      tokens[c.usdcAddress] = {
        trustline: usdcTrustline,
        balanceRaw: usdcRaw.toString(),
        balance: Number(usdcRaw) / 1e7,
        spendableRaw: usdcRaw.toString(),
        spendable: Number(usdcRaw) / 1e7,
      };
    }

    return {
      funded: true,
      xlmBalanceRaw: xlmRaw.toString(),
      xlmBalance: Number(xlmRaw) / 1e7,
      xlmSpendableRaw: xlmSpendable.toString(),
      xlmSpendable: Number(xlmSpendable) / 1e7,
      usdcTrustline,
      usdcBalanceRaw: usdcRaw.toString(),
      usdcBalance: Number(usdcRaw) / 1e7,
      tokens,
    };
  } catch (err: unknown) {
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status === 404) return empty;
    // Network/RPC hiccup while reading balances should not crash the whole portfolio.
    return empty;
  }
}

function parseBalanceString(value: string): bigint {
  const [whole, frac = ''] = value.split('.');
  const padded = (frac + '0000000').slice(0, 7);
  return BigInt(whole || '0') * 10_000_000n + BigInt(padded || '0');
}

export function computePortfolio(
  data: PoolData,
  wallet: string,
  user: PoolUser,
  balances: WalletBalances,
): Portfolio {
  const { pool, reserves } = data;
  const collateral: PositionSlice[] = [];
  const liabilities: PositionSlice[] = [];
  const supply: PositionSlice[] = [];

  let collateralValueUsd = 0;
  let borrowLimitUsd = 0;
  let liabilityValueUsd = 0;
  let effectiveLiabilityUsd = 0;

  for (const snap of reserves) {
    const reserve = getReserveObject(pool, snap.assetId);
    if (!reserve) continue;
    let collateralRaw = 0n;
    let supplyRaw = 0n;
    let liabilitiesRaw = 0n;
    let collateralAmt = 0;
    let supplyAmt = 0;
    let liabilitiesAmt = 0;
    try {
      collateralRaw = BigInt(user.getCollateral(reserve));
      supplyRaw = BigInt(user.getSupply(reserve));
      liabilitiesRaw = BigInt(user.getLiabilities(reserve));
      collateralAmt = user.getCollateralFloat(reserve);
      supplyAmt = user.getSupplyFloat(reserve);
      liabilitiesAmt = user.getLiabilitiesFloat(reserve);
    } catch {
      // Empty / missing positions entry → zero balances.
    }
    const collateralValue = collateralAmt * snap.priceUsd;
    const supplyValue = supplyAmt * snap.priceUsd;
    const liabilityValue = liabilitiesAmt * snap.priceUsd;

    collateralValueUsd += collateralValue;
    borrowLimitUsd += collateralValue * snap.cFactor;
    liabilityValueUsd += liabilityValue;
    effectiveLiabilityUsd += snap.lFactor > 0 ? liabilityValue / snap.lFactor : 0;

    const slice: PositionSlice = {
      assetId: snap.assetId,
      symbol: snap.symbol,
      name: snap.name,
      decimals: snap.decimals,
      collateralRaw: collateralRaw.toString(),
      collateral: collateralAmt,
      supplyRaw: supplyRaw.toString(),
      supply: supplyAmt,
      liabilitiesRaw: liabilitiesRaw.toString(),
      liabilities: liabilitiesAmt,
      collateralValueUsd: collateralValue,
      liabilityValueUsd: liabilityValue,
      supplyValueUsd: supplyValue,
      cFactor: snap.cFactor,
      lFactor: snap.lFactor,
      borrowApr: snap.borrowApr,
      supplyApr: snap.supplyApr,
    };
    if (collateralValue > 0 || collateralRaw > 0n) collateral.push(slice);
    if (liabilityValue > 0 || liabilitiesRaw > 0n) liabilities.push(slice);
    if (supplyValue > 0 || supplyRaw > 0n) supply.push(slice);
  }

  const usdcReserve = reserves.find((r) => r.isUsdc);
  const usdcPrice = usdcReserve?.priceUsd && usdcReserve.priceUsd > 0 ? usdcReserve.priceUsd : 1;
  const usdcLFactor = usdcReserve?.lFactor || 1;
  const excessBorrowLimit = Math.max(0, borrowLimitUsd - effectiveLiabilityUsd);
  const borrowingCapacityUsd = excessBorrowLimit * usdcLFactor;
  const borrowingCapacityUsdc = borrowingCapacityUsd / usdcPrice;
  const healthFactor = effectiveLiabilityUsd > 0 ? borrowLimitUsd / effectiveLiabilityUsd : null;
  const ltv = collateralValueUsd > 0 ? liabilityValueUsd / collateralValueUsd : null;

  return {
    wallet,
    balances,
    collateral,
    liabilities,
    supply,
    totals: {
      collateralValueUsd,
      borrowLimitUsd,
      liabilityValueUsd,
      effectiveLiabilityUsd,
      healthFactor,
      borrowingCapacityUsd,
      borrowingCapacityUsdc,
      ltv,
    },
  };
}

export async function emptyPoolUser(wallet: string): Promise<PoolUser> {
  return new PoolUser(
    wallet,
    new BlendPositions(new Map(), new Map(), new Map()),
    new Map(),
  );
}

export interface FullPortfolioResult {
  data: PoolData;
  portfolio: Portfolio;
}

export async function loadPortfolio(
  wallet: string,
  options?: { fresh?: boolean },
): Promise<FullPortfolioResult> {
  const data = await loadPoolData(options);
  const balancesPromise = loadWalletBalances(wallet, data.reserves);
  let user: PoolUser;
  try {
    user = await data.pool.loadUser(wallet);
  } catch {
    user = await emptyPoolUser(wallet);
  }
  const balances = await balancesPromise;
  return { data, portfolio: computePortfolio(data, wallet, user, balances) };
}

export function reserveByAsset(data: PoolData, assetId: string): ReserveSnapshot | undefined {
  return data.reserves.find((r) => r.assetId === assetId);
}

export function usdcReserve(data: PoolData): ReserveSnapshot | undefined {
  return data.reserves.find((r) => r.isUsdc);
}

export function usdcAssetFromConfig(): Asset {
  const c = getConfig();
  return new Asset('USDC', c.usdcIssuer);
}

export function tokenDecimals(data: PoolData, assetId: string): number {
  return reserveByAsset(data, assetId)?.decimals ?? 7;
}
