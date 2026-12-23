'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownToLine,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Info,
  Layers,
  RefreshCw,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { useWallet } from '@/components/wallet-provider';
import { ConnectPrompt } from '@/components/connect-prompt';
import { OnboardingActions } from '@/components/onboarding-actions';
import { AssetIcon } from '@/components/asset-icon';
import { Alert, Card, EmptyState, HealthMeter, Pill, SectionHeading, Spinner } from '@/components/ui';
import { usePositions } from '@/lib/client/use-positions';
import { colxpnd, getErrorMessage, signSubmitAndWait } from '@/lib/sdk-client';
import { formatSmartAmount, formatUnits, formatUsd, parseUnits } from '@/lib/amount';
import type { PreparedRepay, RepayQuote, TransactionResult } from '@colxpnd/sdk';

type Step = 'idle' | 'preparing' | 'signing' | 'submitting' | 'confirming' | 'done';
type Flow = 'repay_withdraw' | 'repay_only' | 'withdraw_only';

const STEP_LABEL: Record<Step, string> = {
  idle: 'Repay USDC',
  preparing: 'Building transaction…',
  signing: 'Confirm in wallet…',
  submitting: 'Submitting to Stellar…',
  confirming: 'Confirming on-chain…',
  done: 'Repayment complete',
};

function sanitizeAmount(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 7)}`;
}

function safeParseAmount(value: string, decimals: number): bigint {
  if (!/^\d+(\.\d+)?$/.test(value)) return 0n;
  try {
    return parseUnits(value, decimals);
  } catch {
    return 0n;
  }
}

const FLOW_OPTIONS: Array<{
  id: Flow;
  title: string;
  description: string;
  badge?: string;
}> = [
  {
    id: 'repay_withdraw',
    title: 'Repay & withdraw',
    description: 'Repay debt and release collateral in one atomic transaction.',
    badge: 'Default',
  },
  {
    id: 'repay_only',
    title: 'Repay only',
    description: 'Reduce or close your USDC debt without moving collateral.',
  },
  {
    id: 'withdraw_only',
    title: 'Withdraw only',
    description: 'Release excess collateral while keeping your debt healthy.',
  },
];

export default function RepayPage() {
  const { address, signTransaction } = useWallet();
  const { data, loading, error, refresh } = usePositions(address);

  const [flow, setFlow] = useState<Flow>('repay_withdraw');
  const [mode, setMode] = useState<'full' | 'custom'>('full');
  const [repayAmount, setRepayAmount] = useState('');
  const [withdrawAssetId, setWithdrawAssetId] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawTouched, setWithdrawTouched] = useState(false);
  const [quote, setQuote] = useState<RepayQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>('idle');
  const [flowError, setFlowError] = useState<string | null>(null);
  const [result, setResult] = useState<{ tx: TransactionResult; summary: PreparedRepay['summary'] } | null>(null);

  const [withdrawOnlyStep, setWithdrawOnlyStep] = useState<Step>('idle');
  const [withdrawOnlyAmount, setWithdrawOnlyAmount] = useState('');
  const [withdrawOnlyAssetId, setWithdrawOnlyAssetId] = useState('');
  const [withdrawOnlyError, setWithdrawOnlyError] = useState<string | null>(null);
  const [withdrawOnlyResult, setWithdrawOnlyResult] = useState<TransactionResult | null>(null);

  const usdcLiability = data?.liabilities.find((l) => l.symbol === 'USDC');
  const debtRaw = BigInt(usdcLiability?.liabilitiesRaw ?? '0');
  const debtDisplay = usdcLiability ? formatSmartAmount(debtRaw, usdcLiability.decimals) : '0';
  const usdcBalanceRaw = BigInt(data?.balances.usdcBalanceRaw ?? '0');
  const usdcBalance = Number(usdcBalanceRaw) / 1e7;
  const hasDebt = debtRaw > 0n;
  const hasCollateral = Boolean(data?.collateral.length);

  const selectedWithdrawReserve = useMemo(() => {
    if (!data) return null;
    return data.collateral.find((c) => c.assetId === withdrawAssetId) ?? data.collateral[0] ?? null;
  }, [data, withdrawAssetId]);

  const selectedWithdrawOnly = useMemo(() => {
    if (!data) return null;
    return data.collateral.find((c) => c.assetId === withdrawOnlyAssetId) ?? data.collateral[0] ?? null;
  }, [data, withdrawOnlyAssetId]);

  useEffect(() => {
    if (!selectedWithdrawReserve) {
      setWithdrawAssetId('');
      return;
    }
    if (selectedWithdrawReserve.assetId !== withdrawAssetId) {
      setWithdrawAssetId(selectedWithdrawReserve.assetId);
    }
  }, [selectedWithdrawReserve, withdrawAssetId]);

  useEffect(() => {
    if (!selectedWithdrawOnly) {
      setWithdrawOnlyAssetId('');
      return;
    }
    if (selectedWithdrawOnly.assetId !== withdrawOnlyAssetId) {
      setWithdrawOnlyAssetId(selectedWithdrawOnly.assetId);
      setWithdrawOnlyAmount(
        formatUnits(
          BigInt(selectedWithdrawOnly.collateralRaw),
          selectedWithdrawOnly.decimals,
          Math.min(selectedWithdrawOnly.decimals, 7),
        ),
      );
    }
  }, [selectedWithdrawOnly, withdrawOnlyAssetId]);

  const effectiveRepayRaw = mode === 'full'
    ? debtRaw
    : safeParseAmount(repayAmount, usdcLiability?.decimals ?? 7);
  const insufficientUsdc = effectiveRepayRaw > usdcBalanceRaw;
  const busy = step === 'preparing' || step === 'signing' || step === 'submitting' || step === 'confirming';
  const withdrawOnlyBusy =
    withdrawOnlyStep === 'preparing' ||
    withdrawOnlyStep === 'signing' ||
    withdrawOnlyStep === 'submitting' ||
    withdrawOnlyStep === 'confirming';

  // Live repayment preview: interest split, remaining debt, health factor and
  // maximum collateral that can be withdrawn after the repayment.
  useEffect(() => {
    if (!address || !data || flow === 'withdraw_only' || !hasDebt) {
      setQuote(null);
      setQuoteLoading(false);
      setQuoteError(null);
      return;
    }
    if (mode === 'custom' && !/^\d+(\.\d+)?$/.test(repayAmount)) {
      setQuote(null);
      setQuoteLoading(false);
      setQuoteError(null);
      return;
    }
    if (mode === 'custom' && effectiveRepayRaw <= 0n) {
      setQuote(null);
      setQuoteLoading(false);
      setQuoteError(null);
      return;
    }
    let cancelled = false;
    setQuoteLoading(true);
    setQuoteError(null);
    const timer = setTimeout(async () => {
      try {
        const fresh = await colxpnd.repayment.quote({
          wallet: address,
          repayFull: mode === 'full',
          amount: mode === 'full' ? undefined : repayAmount,
        });
        if (!cancelled) setQuote(fresh);
      } catch (err) {
        if (!cancelled) {
          setQuote(null);
          setQuoteError(getErrorMessage(err));
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, data, flow, hasDebt, mode, repayAmount]);

  const selectedWithdrawable = useMemo(() => {
    if (!quote || !selectedWithdrawReserve) return null;
    return quote.summary.withdrawable.find((w) => w.assetId === selectedWithdrawReserve.assetId) ?? null;
  }, [quote, selectedWithdrawReserve]);

  // Keep the combined flow's withdraw amount at the recalculated maximum until
  // the user types a custom amount. After a partial repayment this is the
  // post-repayment cap, never the wallet's entire supplied collateral.
  useEffect(() => {
    if (flow !== 'repay_withdraw' || !selectedWithdrawable || withdrawTouched) return;
    setWithdrawAmount(selectedWithdrawable.withdrawable);
  }, [flow, selectedWithdrawable, withdrawTouched]);

  const withdrawRaw = selectedWithdrawReserve
    ? safeParseAmount(withdrawAmount, selectedWithdrawReserve.decimals)
    : 0n;
  const maxWithdrawRaw = BigInt(selectedWithdrawable?.withdrawableRaw ?? '0');
  const withdrawExceedsMax =
    flow === 'repay_withdraw' && Boolean(selectedWithdrawable) && withdrawRaw > maxWithdrawRaw;
  const withdrawInvalid =
    flow === 'repay_withdraw' &&
    withdrawAmount !== '' &&
    !/^\d+(\.\d+)?$/.test(withdrawAmount) &&
    selectedWithdrawable !== null;
  const combinedWithdrawActive =
    flow === 'repay_withdraw' && Boolean(selectedWithdrawReserve) && withdrawRaw > 0n && !withdrawExceedsMax;

  const submitRepay = useCallback(async () => {
    if (!address || !usdcLiability || !hasDebt) return;
    setFlowError(null);
    setResult(null);
    try {
      setStep('preparing');
      const prepared = await colxpnd.repayment.prepare({
        wallet: address,
        repayFull: mode === 'full',
        amount: mode === 'full' ? undefined : repayAmount,
        withdrawAsset: combinedWithdrawActive && selectedWithdrawReserve ? selectedWithdrawReserve.assetId : undefined,
        withdrawAmount: combinedWithdrawActive && selectedWithdrawReserve ? withdrawAmount : undefined,
      });
      setStep('signing');
      const tx = await signSubmitAndWait({
        xdr: prepared.xdr,
        networkPassphrase: prepared.networkPassphrase,
        signTransaction,
        onHash: () => setStep('confirming'),
      });
      if (tx.transaction.status === 'success') {
        setStep('done');
        setResult({ tx, summary: prepared.summary });
        if (mode === 'custom') setRepayAmount('');
        setWithdrawTouched(false);
      } else {
        setStep('idle');
        setFlowError(tx.transaction.error || 'The repayment transaction did not confirm successfully.');
      }
      await refresh();
    } catch (err) {
      setStep('idle');
      setFlowError(getErrorMessage(err));
    }
  }, [
    address,
    usdcLiability,
    hasDebt,
    mode,
    repayAmount,
    combinedWithdrawActive,
    selectedWithdrawReserve,
    withdrawAmount,
    signTransaction,
    refresh,
  ]);

  const submitWithdrawOnly = useCallback(async () => {
    if (!address || !selectedWithdrawOnly) return;
    setWithdrawOnlyError(null);
    setWithdrawOnlyResult(null);
    try {
      setWithdrawOnlyStep('preparing');
      const prepared = await colxpnd.withdraw.prepare({
        wallet: address,
        asset: selectedWithdrawOnly.assetId,
        amount: withdrawOnlyAmount,
      });
      setWithdrawOnlyStep('signing');
      const tx = await signSubmitAndWait({
        xdr: prepared.xdr,
        networkPassphrase: prepared.networkPassphrase,
        signTransaction,
        onHash: () => setWithdrawOnlyStep('confirming'),
      });
      if (tx.transaction.status === 'success') {
        setWithdrawOnlyStep('done');
        setWithdrawOnlyResult(tx);
      } else {
        setWithdrawOnlyStep('idle');
        setWithdrawOnlyError(tx.transaction.error || 'The withdrawal did not confirm successfully.');
      }
      await refresh();
    } catch (err) {
      setWithdrawOnlyStep('idle');
      setWithdrawOnlyError(getErrorMessage(err));
    }
  }, [address, selectedWithdrawOnly, withdrawOnlyAmount, signTransaction, refresh]);

  if (!address) return <ConnectPrompt title="Connect your wallet to repay" />;

  if (error && !data) {
    return (
      <div className="page-wrap pt-10">
        <Alert tone="danger" title="Could not load your position">
          {error}
          <button type="button" onClick={() => void refresh()} className="btn-secondary btn-sm mt-3">
            <RefreshCw className="h-4 w-4" /> Try again
          </button>
        </Alert>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="page-wrap pt-10">
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="h-[520px] animate-pulse-soft rounded-3xl border border-line bg-surface lg:col-span-2" />
          <div className="h-[380px] animate-pulse-soft rounded-3xl border border-line bg-surface" />
        </div>
      </div>
    );
  }

  const activeQuote = flow === 'repay_withdraw' ? quote : flow === 'repay_only' ? quote : null;
  const canSubmitRepay =
    !busy &&
    hasDebt &&
    !insufficientUsdc &&
    quote !== null &&
    !quoteError &&
    !withdrawExceedsMax &&
    !withdrawInvalid &&
    (mode === 'full' || effectiveRepayRaw > 0n) &&
    data.balances.usdcTrustline;

  return (
    <div className="page-wrap pt-6 sm:pt-8">
      <SectionHeading
        eyebrow="Repay"
        title="Repay debt. Release collateral."
        description="Repayments go straight to Blend, reduce your USDC liability, and release the collateral that backed it. Repay and withdraw together in one atomic transaction."
        actions={
          <button type="button" onClick={() => void refresh()} disabled={loading} className="btn-secondary btn-sm">
            {loading ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Refresh
          </button>
        }
      />

      {!data.balances.funded || !data.balances.usdcTrustline ? (
        <Card className="mb-5 p-5">
          <div className="mb-4 text-lg font-extrabold">Wallet setup</div>
          <OnboardingActions
            wallet={address}
            funded={data.balances.funded}
            usdcTrustline={data.balances.usdcTrustline}
            onDone={async () => {
              await new Promise((r) => setTimeout(r, 1200));
              await refresh();
            }}
          />
        </Card>
      ) : null}

      <div className="mb-5 grid gap-2 sm:grid-cols-3">
        {FLOW_OPTIONS.map((option) => {
          const active = flow === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => setFlow(option.id)}
              className={`rounded-2xl border p-4 text-left transition ${
                active
                  ? 'border-ink bg-lime/20 shadow-soft dark:border-lime'
                  : 'border-line bg-surface hover:border-ink/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2 font-extrabold">
                  {option.title}
                  {option.badge && (
                    <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-lime dark:bg-lime dark:text-ink">
                      {option.badge}
                    </span>
                  )}
                </span>
                {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" />}
              </div>
              <div className="mt-1 text-xs font-semibold leading-snug text-muted">{option.description}</div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {flow === 'withdraw_only' ? (
            hasCollateral ? (
              <Card className="p-5 sm:p-7">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="label">Withdraw only</div>
                    <h2 className="mt-1 text-2xl font-extrabold">Withdraw collateral</h2>
                    <p className="mt-1 text-sm font-medium text-muted">
                      Withdraw unused or excess collateral from Blend. If you still have debt, Blend only allows withdrawals that keep your position healthy.
                    </p>
                  </div>
                  <Layers className="h-6 w-6 shrink-0 text-brand dark:text-lime" />
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <div>
                    <div className="label mb-2">Asset</div>
                    <div className="flex flex-wrap gap-2">
                      {data.collateral.map((c) => (
                        <button
                          key={c.assetId}
                          type="button"
                          onClick={() => {
                            setWithdrawOnlyAssetId(c.assetId);
                            setWithdrawOnlyAmount(
                              formatUnits(BigInt(c.collateralRaw), c.decimals, Math.min(c.decimals, 7)),
                            );
                          }}
                          className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-bold transition ${
                            selectedWithdrawOnly?.assetId === c.assetId
                              ? 'border-ink bg-lime/30 dark:border-lime'
                              : 'border-line bg-surface2 hover:border-ink/25'
                          }`}
                        >
                          <AssetIcon symbol={c.symbol} size="sm" /> {c.symbol}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="label mb-2 block" htmlFor="withdraw-only-amount">Amount</label>
                    <div className="relative">
                      <input
                        id="withdraw-only-amount"
                        inputMode="decimal"
                        value={withdrawOnlyAmount}
                        onChange={(e) => setWithdrawOnlyAmount(sanitizeAmount(e.target.value))}
                        className="input h-11 pr-20 text-base tnum"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-extrabold text-muted">
                        {selectedWithdrawOnly?.symbol}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void submitWithdrawOnly()}
                    disabled={withdrawOnlyBusy || !selectedWithdrawOnly}
                    className="btn-secondary h-11"
                  >
                    {withdrawOnlyBusy ? <Spinner /> : <ArrowDownToLine className="h-4 w-4" />}
                    {withdrawOnlyBusy ? 'Working…' : 'Withdraw'}
                  </button>
                </div>
                {withdrawOnlyError && <Alert tone="danger" className="mt-3">{withdrawOnlyError}</Alert>}
                {withdrawOnlyStep === 'done' && withdrawOnlyResult && (
                  <Alert tone="success" className="mt-3">
                    Collateral withdrawn in transaction{' '}
                    <a
                      href={withdrawOnlyResult.transaction.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold underline underline-offset-2"
                    >
                      {withdrawOnlyResult.transaction.hash.slice(0, 10)}…
                    </a>
                    .
                  </Alert>
                )}
              </Card>
            ) : (
              <Card className="p-6">
                <EmptyState
                  icon={<Layers className="h-5 w-5" />}
                  title="No collateral to withdraw"
                  action={
                    <button type="button" onClick={() => setFlow('repay_withdraw')} className="btn-secondary btn-sm">
                      Back to Repay &amp; withdraw
                    </button>
                  }
                >
                  Supply collateral to Blend from the Borrow page before you can withdraw it.
                </EmptyState>
              </Card>
            )
          ) : (
            <Card className="p-5 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="label">Outstanding USDC debt</div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-4xl font-extrabold tnum">{debtDisplay}</span>
                    <span className="text-lg font-bold text-muted">USDC</span>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-muted">
                    {usdcLiability
                      ? `${formatUsd(usdcLiability.liabilityValueUsd)} at ${usdcLiability.borrowApr.toFixed(2)}% borrow APR`
                      : 'No outstanding borrowing'}
                  </div>
                </div>
                <div className="rounded-2xl border border-line bg-surface2 px-4 py-3 text-right">
                  <div className="label">Wallet USDC</div>
                  <div className="mt-0.5 text-xl font-extrabold tnum">
                    {usdcBalance.toLocaleString('en-US', { maximumFractionDigits: 4 })}
                  </div>
                  <button
                    type="button"
                    onClick={() => void refresh()}
                    className="text-xs font-bold text-muted underline underline-offset-2 hover:text-ink"
                  >
                    Refresh balance
                  </button>
                </div>
              </div>

              {!hasDebt ? (
                <div className="mt-6">
                  <EmptyState
                    icon={<CheckCircle2 className="h-5 w-5 text-ok" />}
                    title="You have no USDC debt to repay"
                    action={
                      <div className="flex flex-wrap justify-center gap-2">
                        <Link href="/borrow" className="btn-primary btn-sm">
                          Borrow USDC <ArrowRight className="h-4 w-4" />
                        </Link>
                        <Link href="/store" className="btn-secondary btn-sm">
                          Pay at store
                        </Link>
                        {hasCollateral && (
                          <button type="button" onClick={() => setFlow('withdraw_only')} className="btn-secondary btn-sm">
                            Withdraw collateral
                          </button>
                        )}
                      </div>
                    }
                  >
                    Any collateral you supplied to Blend can be withdrawn once you have no outstanding liabilities.
                  </EmptyState>
                </div>
              ) : (
                <>
                  <div className="mt-6">
                    <div className="label mb-2">Repayment amount</div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setMode('full')}
                        className={`rounded-2xl border p-4 text-left transition ${
                          mode === 'full'
                            ? 'border-ink bg-lime/20 shadow-soft dark:border-lime'
                            : 'border-line bg-surface2 hover:border-ink/25'
                        }`}
                      >
                        <div className="flex items-center justify-between font-extrabold">
                          Repay full {mode === 'full' && <CheckCircle2 className="h-4 w-4 text-ok" />}
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-muted tnum">{debtDisplay} USDC</div>
                        <div className="text-xs font-medium text-muted">Closes the full USDC liability including accrued interest</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('custom')}
                        className={`rounded-2xl border p-4 text-left transition ${
                          mode === 'custom'
                            ? 'border-ink bg-lime/20 shadow-soft dark:border-lime'
                            : 'border-line bg-surface2 hover:border-ink/25'
                        }`}
                      >
                        <div className="flex items-center justify-between font-extrabold">
                          Partial repayment {mode === 'custom' && <CheckCircle2 className="h-4 w-4 text-ok" />}
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-muted">Choose a specific amount</div>
                        <div className="text-xs font-medium text-muted">Remaining debt stays open and must stay collateralized</div>
                      </button>
                    </div>
                    {mode === 'custom' && (
                      <div className="relative mt-3">
                        <input
                          inputMode="decimal"
                          placeholder="0.00"
                          value={repayAmount}
                          onChange={(e) => setRepayAmount(sanitizeAmount(e.target.value))}
                          className="input h-14 pr-24 text-2xl font-extrabold tnum"
                        />
                        <span className="pointer-events-none absolute right-4 top-1/2 flex -translate-y-1/2 items-center gap-2 font-extrabold text-muted">
                          <AssetIcon symbol="USDC" size="sm" /> USDC
                        </span>
                      </div>
                    )}
                  </div>

                  {insufficientUsdc && (
                    <Alert tone="warn" title="Not enough USDC in your wallet" className="mt-4">
                      You need {(Number(effectiveRepayRaw) / 1e7).toLocaleString('en-US', { maximumFractionDigits: 4 })} USDC but have{' '}
                      {usdcBalance.toLocaleString('en-US', { maximumFractionDigits: 4 })}. You can get Blend testnet USDC from the{' '}
                      <a href="https://testnet.blend.capital" target="_blank" rel="noreferrer" className="font-bold underline underline-offset-2">
                        Blend testnet faucet
                      </a>
                      .
                    </Alert>
                  )}

                  {/* Repayment preview with interest breakdown and post-repayment collateral cap */}
                  <div className="mt-5 rounded-3xl border border-line bg-surface2 p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-extrabold">Repayment preview</div>
                      {quoteLoading ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-muted">
                          <Spinner className="h-3.5 w-3.5" /> Updating
                        </span>
                      ) : activeQuote ? (
                        <Pill tone="ok">Live from Blend</Pill>
                      ) : null}
                    </div>
                    {quoteError && <Alert tone="warn" className="mt-3">{quoteError}</Alert>}
                    {activeQuote && (
                      <>
                        <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
                          <div className="rounded-2xl border border-line bg-surface p-3.5">
                            <div className="label">Outstanding principal</div>
                            <div className="mt-1 text-xl font-extrabold tnum">{activeQuote.summary.principalBefore} USDC</div>
                            <div className="text-xs font-semibold text-muted">Original borrowed amount still owed</div>
                          </div>
                          <div className="rounded-2xl border border-line bg-surface p-3.5">
                            <div className="label">Accrued interest</div>
                            <div className="mt-1 text-xl font-extrabold tnum">{activeQuote.summary.accruedInterestBefore} USDC</div>
                            <div className="text-xs font-semibold text-muted">Accrued on debt at {activeQuote.summary.interest.borrowApr.toFixed(2)}% APR</div>
                          </div>
                          <div className="rounded-2xl border border-ink/25 bg-lime/10 p-3.5 dark:border-lime/30">
                            <div className="label">Total repayment</div>
                            <div className="mt-1 text-xl font-extrabold tnum">{activeQuote.summary.interest.totalRepay} USDC</div>
                            <div className="text-xs font-semibold text-muted">
                              Principal {activeQuote.summary.interest.repayPrincipal} + interest {activeQuote.summary.interest.repayInterest}
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <div className="label">Position after this repayment</div>
                            <div className="mt-0.5 text-sm font-semibold text-muted">
                              Remaining debt: <span className="font-extrabold text-ink">{activeQuote.summary.debtAfter} USDC</span>
                              {' '}· Health factor:{' '}
                              {activeQuote.summary.healthFactorBefore === null ? 'No debt' : activeQuote.summary.healthFactorBefore.toFixed(2)}
                              {' '}→ {activeQuote.summary.healthFactorAfter === null ? 'No debt' : activeQuote.summary.healthFactorAfter.toFixed(2)}
                            </div>
                          </div>
                          <div className="w-full sm:w-48">
                            <HealthMeter value={activeQuote.summary.healthFactorAfter} />
                          </div>
                        </div>
                        {activeQuote.summary.interest.source === 'current_debt' && (
                          <p className="mt-2 text-xs font-semibold text-muted">
                            A complete COLXPND borrow history was not found for this wallet, so the current Blend debt is shown as principal with zero recorded accrued interest.
                          </p>
                        )}
                        {activeQuote.warnings.map((warning) => (
                          <Alert key={warning} tone="warn" className="mt-3">{warning}</Alert>
                        ))}
                      </>
                    )}
                  </div>

                  {flow === 'repay_withdraw' && (
                    <div className="mt-5 rounded-3xl border border-line bg-surface2 p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="font-extrabold">Release collateral after repayment</div>
                          <div className="mt-0.5 text-sm font-medium text-muted">
                            Withdraw collateral in the same atomic transaction. The cap below is recalculated from your remaining debt, collateral factors and health threshold.
                          </div>
                        </div>
                        <Pill tone="lime">Atomic</Pill>
                      </div>
                      {!hasCollateral || !selectedWithdrawReserve ? (
                        <div className="mt-4 rounded-2xl border border-line bg-surface p-3 text-sm font-semibold text-muted">
                          This wallet has no supplied collateral to release. The repayment will run as a repay-only transaction.
                        </div>
                      ) : (
                        <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
                          <div>
                            <div className="label mb-2">Collateral asset</div>
                            <div className="flex flex-wrap gap-2">
                              {data.collateral.map((c) => (
                                <button
                                  key={c.assetId}
                                  type="button"
                                  onClick={() => {
                                    setWithdrawAssetId(c.assetId);
                                    setWithdrawTouched(false);
                                  }}
                                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-bold transition ${
                                    selectedWithdrawReserve.assetId === c.assetId
                                      ? 'border-ink bg-lime/30 dark:border-lime'
                                      : 'border-line bg-surface hover:border-ink/25'
                                  }`}
                                >
                                  <AssetIcon symbol={c.symbol} size="sm" /> {c.symbol}
                                </button>
                              ))}
                            </div>
                            {selectedWithdrawable ? (
                              <div className="mt-2 rounded-xl border border-line bg-surface p-2.5 text-xs font-semibold leading-snug text-muted">
                                Supplied: {selectedWithdrawable.supplied} {selectedWithdrawable.symbol}
                                <br />
                                <span className="font-extrabold text-ink">Max withdrawable after this repayment: {selectedWithdrawable.withdrawable} {selectedWithdrawable.symbol}</span>
                                <br />
                                ≈ {formatUsd(selectedWithdrawable.withdrawableValueUsd)} at health factor ≥ 1.01
                              </div>
                            ) : (
                              <div className="mt-2 text-xs font-semibold text-muted">Calculating withdrawable collateral…</div>
                            )}
                          </div>
                          <div>
                            <label className="label mb-2 block" htmlFor="withdraw-amount">Amount to withdraw</label>
                            <div className="relative">
                              <input
                                id="withdraw-amount"
                                inputMode="decimal"
                                value={withdrawAmount}
                                onChange={(e) => {
                                  setWithdrawAmount(sanitizeAmount(e.target.value));
                                  setWithdrawTouched(true);
                                }}
                                className="input h-12 pr-24 text-lg tnum"
                              />
                              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-extrabold text-muted">
                                {selectedWithdrawReserve.symbol}
                              </span>
                            </div>
                            {selectedWithdrawable && (
                              <button
                                type="button"
                                onClick={() => {
                                  setWithdrawTouched(true);
                                  setWithdrawAmount(selectedWithdrawable.withdrawable);
                                }}
                                className="mt-2 text-xs font-bold text-muted underline underline-offset-2 hover:text-ink"
                              >
                                Use max after repayment ({selectedWithdrawable.withdrawable} {selectedWithdrawable.symbol})
                              </button>
                            )}
                            {withdrawExceedsMax && (
                              <Alert tone="warn" className="mt-2">
                                After repaying {activeQuote ? `${activeQuote.summary.repayAmount} USDC` : 'this amount'}, at most{' '}
                                {selectedWithdrawable?.withdrawable} {selectedWithdrawReserve.symbol} can be withdrawn while keeping the remaining debt collateralized. Repay more or lower the withdrawal amount.
                              </Alert>
                            )}
                            {withdrawInvalid && (
                              <Alert tone="warn" className="mt-2">Enter a valid withdrawal amount.</Alert>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {flowError && <Alert tone="danger" title="Repayment did not complete" className="mt-4">{flowError}</Alert>}
                  {step === 'done' && result && (
                    <Alert tone="success" title="Repayment confirmed on-chain" className="mt-4">
                      <div className="mt-1 flex flex-wrap items-center gap-3">
                        <span>
                          Paid {result.summary.repayAmount} USDC total (principal {result.summary.interest.repayPrincipal} + accrued interest {result.summary.interest.repayInterest}). Remaining debt: {result.summary.debtAfter} USDC.
                          {result.summary.withdrawAmountRaw
                            ? ` Withdrew ${result.summary.withdrawAmount} ${result.summary.withdrawAssetSymbol}.`
                            : ''}
                        </span>
                        <a
                          href={result.tx.transaction.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-ink underline decoration-line underline-offset-4"
                        >
                          View transaction <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </Alert>
                  )}

                  <button
                    type="button"
                    onClick={() => void submitRepay()}
                    disabled={!canSubmitRepay}
                    className="btn-primary mt-5 w-full py-4 text-lg"
                  >
                    {busy ? <Spinner className="h-5 w-5" /> : <ArrowDownToLine className="h-5 w-5" />}
                    {busy
                      ? STEP_LABEL[step]
                      : mode === 'full'
                        ? flow === 'repay_withdraw' && combinedWithdrawActive
                          ? `Repay ${debtDisplay} USDC & withdraw ${withdrawAmount} ${selectedWithdrawReserve?.symbol}`
                          : `Repay ${debtDisplay} USDC in full`
                        : flow === 'repay_withdraw' && combinedWithdrawActive
                          ? `Repay ${repayAmount || '0'} USDC & withdraw ${withdrawAmount} ${selectedWithdrawReserve?.symbol}`
                          : `Repay ${repayAmount || '0'} USDC`}
                  </button>
                  <div className="mt-3 flex items-start gap-2 text-xs font-medium leading-relaxed text-muted">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Interest accrues until the transaction is confirmed, so the exact repayment total is re-read from Blend when your transaction is prepared and simulated. A partial repayment leaves the remaining debt open; only collateral that keeps the remaining debt above Blend&apos;s health threshold can be withdrawn.
                    </span>
                  </div>
                </>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card className="p-5 sm:p-6">
            <div className="label">Position snapshot</div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-surface2 p-3.5">
                <div className="label">Collateral</div>
                <div className="mt-1 text-xl font-extrabold tnum">{formatUsd(data.totals.collateralValueUsd)}</div>
              </div>
              <div className="rounded-2xl bg-surface2 p-3.5">
                <div className="label">Debt</div>
                <div className="mt-1 text-xl font-extrabold tnum">{formatUsd(data.totals.liabilityValueUsd)}</div>
              </div>
            </div>
            <div className="mt-4">
              <div className="label mb-2">Health factor</div>
              <HealthMeter value={data.totals.healthFactor} />
            </div>
            <div className="mt-4 space-y-2">
              {data.collateral.map((c) => (
                <div key={c.assetId} className="flex items-center justify-between rounded-2xl border border-line bg-surface2 p-3">
                  <span className="flex items-center gap-2 font-extrabold">
                    <AssetIcon symbol={c.symbol} size="sm" /> {c.symbol}
                  </span>
                  <span className="text-right">
                    <span className="block font-extrabold tnum">{formatSmartAmount(BigInt(c.collateralRaw), c.decimals)}</span>
                    <span className="block text-xs font-semibold text-muted">{formatUsd(c.collateralValueUsd)}</span>
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2 font-extrabold">
              <Info className="h-4 w-4 text-brand dark:text-lime" /> How repayment works
            </div>
            <p className="mt-2 text-sm font-medium leading-relaxed text-muted">
              Repay sends USDC from your wallet to the Blend pool through the COLXPND adapter. Your liability updates on-chain immediately. Repay &amp; withdraw releases only collateral that keeps any remaining debt above Blend&apos;s health threshold, all in one transaction.
            </p>
          </Card>

          <Link href="/borrow" className="btn-secondary w-full">
            <Wallet className="h-4 w-4" /> Go to Borrow
          </Link>
        </div>
      </div>
    </div>
  );
}
