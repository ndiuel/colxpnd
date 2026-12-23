import { describe, expect, it } from 'vitest';
import {
  computeDebtComposition,
  computeWithdrawableAssets,
  type RecordedDebtActivity,
} from '@/lib/services/positions';
import { repayQuoteSchema } from '@/lib/validation';

const XLM = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const USDC = 'CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU';
const WALLET = 'GAQTTFUEU7FNWSTNCCHA7VJ6XEJZR5JMVLG5Z7OGWJP6QEUU3RKACIK5';
const ONE = 10_000_000n;

type ReserveLike = {
  assetId: string;
  symbol: string;
  decimals: number;
  cFactor: number;
  lFactor: number;
  priceUsd: number;
  isUsdc: boolean;
  borrowApr: number;
};

function usdcReserve(): ReserveLike {
  return {
    assetId: USDC,
    symbol: 'USDC',
    decimals: 7,
    cFactor: 0.9,
    lFactor: 1,
    priceUsd: 1,
    isUsdc: true,
    borrowApr: 5,
  };
}

function xlmReserve(): ReserveLike {
  return {
    assetId: XLM,
    symbol: 'XLM',
    decimals: 7,
    cFactor: 0.75,
    lFactor: 0.85,
    priceUsd: 0.1,
    isUsdc: false,
    borrowApr: 0,
  };
}

function portfolioWith(xlmCollateralRaw: bigint, borrowLimitUsd: number) {
  return {
    collateral: [
      {
        assetId: XLM,
        symbol: 'XLM',
        decimals: 7,
        cFactor: 0.75,
        collateralRaw: xlmCollateralRaw.toString(),
      },
    ],
    totals: { borrowLimitUsd },
  };
}

describe('repayment interest composition', () => {
  const borrowed: RecordedDebtActivity = {
    totalBorrowedRaw: 150n * ONE,
    totalRepaidRaw: 100n * ONE,
    count: 2,
  };

  it('splits current debt into principal and accrued interest', () => {
    const composition = computeDebtComposition(55n * ONE, borrowed);
    expect(composition.source).toBe('recorded_activity');
    expect(composition.principalRaw).toBe(50n * ONE);
    expect(composition.accruedInterestRaw).toBe(5n * ONE);
  });

  it('treats debt with no COLXPND history as principal', () => {
    const composition = computeDebtComposition(42n * ONE, {
      totalBorrowedRaw: 0n,
      totalRepaidRaw: 0n,
      count: 0,
    });
    expect(composition.source).toBe('current_debt');
    expect(composition.principalRaw).toBe(42n * ONE);
    expect(composition.accruedInterestRaw).toBe(0n);
  });

  it('never reports negative principal when repay activity exceeds borrows', () => {
    const composition = computeDebtComposition(3n * ONE, {
      totalBorrowedRaw: 10n * ONE,
      totalRepaidRaw: 12n * ONE,
      count: 3,
    });
    expect(composition.principalRaw).toBe(0n);
    expect(composition.accruedInterestRaw).toBe(3n * ONE);
  });

  it('falls back to current debt when recorded history is incomplete', () => {
    const now = Date.UTC(2026, 11, 23);
    const composition = computeDebtComposition(
      30n * ONE,
      {
        totalBorrowedRaw: 10n * ONE,
        totalRepaidRaw: 0n,
        count: 2,
        firstBorrowAt: now - 2 * 24 * 60 * 60 * 1000,
      },
      { borrowApr: 5, nowMs: now, usdcDecimals: 7 },
    );
    expect(composition.source).toBe('current_debt');
    expect(composition.principalRaw).toBe(30n * ONE);
    expect(composition.accruedInterestRaw).toBe(0n);
  });

  it('keeps the recorded split when implied interest is plausible', () => {
    const now = Date.UTC(2026, 11, 23);
    const composition = computeDebtComposition(
      55n * ONE,
      {
        totalBorrowedRaw: 150n * ONE,
        totalRepaidRaw: 100n * ONE,
        count: 2,
        firstBorrowAt: now - 200 * 24 * 60 * 60 * 1000,
      },
      { borrowApr: 5, nowMs: now, usdcDecimals: 7 },
    );
    expect(composition.source).toBe('recorded_activity');
    expect(composition.principalRaw).toBe(50n * ONE);
    expect(composition.accruedInterestRaw).toBe(5n * ONE);
  });

  it('validates repay quote inputs', () => {
    expect(repayQuoteSchema.safeParse({ wallet: WALLET, amount: '100', repayFull: false }).success).toBe(true);
    expect(repayQuoteSchema.safeParse({ wallet: WALLET, repayFull: true }).success).toBe(true);
    expect(repayQuoteSchema.safeParse({ wallet: 'bad-wallet', repayFull: true }).success).toBe(false);
  });
});

describe('withdrawable collateral after partial repayment', () => {
  // 1000 XLM @ $0.10 = $100 collateral value; 75% cFactor => $75 borrow limit.
  const reserves = [xlmReserve(), usdcReserve()];
  const data = { reserves } as never;

  it('caps withdrawal from the remaining debt after repaying $50 of $60', () => {
    const portfolio = portfolioWith(1000n * ONE, 75) as never;
    const after = computeWithdrawableAssets(data, portfolio, usdcReserve() as never, 10n * ONE);
    const xlm = after.find((asset) => asset.assetId === XLM)!;

    // Remaining debt $10 requires $10 * 1.01 = $10.10 borrow limit.
    // Excess limit $75 - $10.10 = $64.90 => / 0.75 cFactor = $86.5333 value => 865.3333 XLM.
    expect(xlm.suppliedRaw).toBe((1000n * ONE).toString());
    expect(Number(xlm.withdrawableRaw) / Number(ONE)).toBeCloseTo(865.3333333, 4);
    expect(BigInt(xlm.withdrawableRaw)).toBeLessThan(1000n * ONE);
  });

  it('unlocks all collateral once the full debt is repaid', () => {
    const portfolio = portfolioWith(1000n * ONE, 75) as never;
    const after = computeWithdrawableAssets(data, portfolio, usdcReserve() as never, 0n);
    const xlm = after.find((asset) => asset.assetId === XLM)!;
    expect(xlm.withdrawableRaw).toBe((1000n * ONE).toString());
  });

  it('returns zero when the remaining debt already exceeds the borrow limit', () => {
    const portfolio = portfolioWith(1000n * ONE, 75) as never;
    // $100 debt needs $101 borrow limit, more than the $75 available.
    const after = computeWithdrawableAssets(data, portfolio, usdcReserve() as never, 100n * ONE);
    const xlm = after.find((asset) => asset.assetId === XLM)!;
    expect(xlm.withdrawableRaw).toBe('0');
  });
});
