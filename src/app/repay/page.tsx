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
import { formatSmartAmount, formatUnits, formatUsd } from '@/lib/amount';
import type { PreparedRepay, TransactionResult } from '@colxpnd/sdk';

type Step = 'idle' | 'preparing' | 'signing' | 'submitting' | 'confirming' | 'done';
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

export default function RepayPage() {
  const { address, signTransaction } = useWallet();
  const { data, loading, error, refresh } = usePositions(address);

  const [mode, setMode] = useState<'full' | 'custom'>('full');
  const [repayAmount, setRepayAmount] = useState('');
  const [withdrawEnabled, setWithdrawEnabled] = useState(false);
  const [withdrawAssetId, setWithdrawAssetId] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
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
      setWithdrawOnlyAmount(formatUnits(BigInt(selectedWithdrawOnly.collateralRaw), selectedWithdrawOnly.decimals, Math.min(selectedWithdrawOnly.decimals, 7)));
    }
  }, [selectedWithdrawOnly, withdrawOnlyAssetId]);

  useEffect(() => {
    if (!withdrawEnabled || !selectedWithdrawReserve) return;
    setWithdrawAmount(formatUnits(BigInt(selectedWithdrawReserve.collateralRaw), selectedWithdrawReserve.decimals, Math.min(selectedWithdrawReserve.decimals, 7)));
  }, [withdrawEnabled, selectedWithdrawReserve]);

  const effectiveRepayRaw = mode === 'full' ? debtRaw : (() => {
    try {
      if (!/^\d+(\.\d+)?$/.test(repayAmount)) return 0n;
      const [whole, frac = ''] = repayAmount.split('.');
      return BigInt(whole) * 10_000_000n + BigInt((frac + '0000000').slice(0, 7));
    } catch {
      return 0n;
    }
  })();
  const insufficientUsdc = effectiveRepayRaw > usdcBalanceRaw;
  const busy = step === 'preparing' || step === 'signing' || step === 'submitting' || step === 'confirming';
  const withdrawOnlyBusy = withdrawOnlyStep === 'preparing' || withdrawOnlyStep === 'signing' || withdrawOnlyStep === 'submitting' || withdrawOnlyStep === 'confirming';

  const submitRepay = useCallback(async () => {
    if (!address || !usdcLiability) return;
    setFlowError(null);
    setResult(null);
    try {
      setStep('preparing');
      const prepared = await colxpnd.repayment.prepare({
        wallet: address,
        repayFull: mode === 'full',
        amount: mode === 'full' ? undefined : repayAmount,
        withdrawAsset: withdrawEnabled && selectedWithdrawReserve ? selectedWithdrawReserve.assetId : undefined,
        withdrawAmount: withdrawEnabled && selectedWithdrawReserve ? withdrawAmount : undefined,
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
        setRepayAmount('');
      } else {
        setStep('idle');
        setFlowError(tx.transaction.error || 'The repayment transaction did not confirm successfully.');
      }
      await refresh();
    } catch (err) {
      setStep('idle');
      setFlowError(getErrorMessage(err));
    }
  }, [address, usdcLiability, mode, repayAmount, withdrawEnabled, selectedWithdrawReserve, withdrawAmount, signTransaction, refresh]);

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

  const hasDebt = debtRaw > 0n;
  const hasCollateral = data.collateral.length > 0;

  return (
    <div className="page-wrap pt-6 sm:pt-8">
      <SectionHeading
        eyebrow="Repay"
        title="Repay debt. Release collateral."
        description="Repayments go straight to Blend, reduce your USDC liability, and let you withdraw the collateral that backed it."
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

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card className="p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="label">Outstanding USDC debt</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-4xl font-extrabold tnum">{debtDisplay}</span>
                  <span className="text-lg font-bold text-muted">USDC</span>
                </div>
                <div className="mt-1 text-sm font-semibold text-muted">
                  {usdcLiability ? `${formatUsd(usdcLiability.liabilityValueUsd)} at ${usdcLiability.borrowApr.toFixed(2)}% borrow APR` : 'No outstanding borrowing'}
                </div>
              </div>
              <div className="rounded-2xl border border-line bg-surface2 px-4 py-3 text-right">
                <div className="label">Wallet USDC</div>
                <div className="mt-0.5 text-xl font-extrabold tnum">{usdcBalance.toLocaleString('en-US', { maximumFractionDigits: 4 })}</div>
                <button type="button" onClick={() => void refresh()} className="text-xs font-bold text-muted underline underline-offset-2 hover:text-ink">Refresh balance</button>
              </div>
            </div>

            {!hasDebt ? (
              <div className="mt-6">
                <EmptyState
                  icon={<CheckCircle2 className="h-5 w-5 text-ok" />}
                  title="You have no USDC debt to repay"
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Link href="/borrow" className="btn-primary btn-sm">Borrow USDC <ArrowRight className="h-4 w-4" /></Link>
                      <Link href="/store" className="btn-secondary btn-sm">Pay at store</Link>
                    </div>
                  }
                >
                  Any collateral you supplied to Blend can be withdrawn below once you have no outstanding liabilities.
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
                      className={`rounded-2xl border p-4 text-left transition ${mode === 'full' ? 'border-ink bg-lime/20 shadow-soft dark:border-lime' : 'border-line bg-surface2 hover:border-ink/25'}`}
                    >
                      <div className="flex items-center justify-between font-extrabold">Repay full {mode === 'full' && <CheckCircle2 className="h-4 w-4 text-ok" />}</div>
                      <div className="mt-0.5 text-sm font-semibold text-muted tnum">{debtDisplay} USDC</div>
                      <div className="text-xs font-medium text-muted">Closes the full USDC liability</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('custom')}
                      className={`rounded-2xl border p-4 text-left transition ${mode === 'custom' ? 'border-ink bg-lime/20 shadow-soft dark:border-lime' : 'border-line bg-surface2 hover:border-ink/25'}`}
                    >
                      <div className="flex items-center justify-between font-extrabold">Partial repayment {mode === 'custom' && <CheckCircle2 className="h-4 w-4 text-ok" />}</div>
                      <div className="mt-0.5 text-sm font-semibold text-muted">Choose a specific amount</div>
                      <div className="text-xs font-medium text-muted">Keep the rest of the loan open</div>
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
                    You need {(Number(effectiveRepayRaw) / 1e7).toLocaleString('en-US', { maximumFractionDigits: 4 })} USDC but have {usdcBalance.toLocaleString('en-US', { maximumFractionDigits: 4 })}. You can get Blend testnet USDC from the{' '}
                    <a href="https://testnet.blend.capital" target="_blank" rel="noreferrer" className="font-bold underline underline-offset-2">Blend testnet faucet</a>.
                  </Alert>
                )}

                <div className="mt-6 rounded-3xl border border-line bg-surface2 p-4 sm:p-5">
                  <label className="flex cursor-pointer items-center justify-between gap-4">
                    <span>
                      <span className="block font-extrabold">Repay & release collateral</span>
                      <span className="block text-sm font-medium text-muted">Withdraw supplied collateral in the same atomic transaction.</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={withdrawEnabled}
                      onChange={(e) => setWithdrawEnabled(e.target.checked)}
                      className="h-5 w-5 accent-[rgb(var(--brand))]"
                    />
                  </label>
                  {withdrawEnabled && (
                    <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
                      <div>
                        <div className="label mb-2">Collateral asset</div>
                        <div className="flex flex-wrap gap-2">
                          {data.collateral.map((c) => (
                            <button
                              key={c.assetId}
                              type="button"
                              onClick={() => setWithdrawAssetId(c.assetId)}
                              className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-bold transition ${
                                selectedWithdrawReserve?.assetId === c.assetId
                                  ? 'border-ink bg-lime/30 dark:border-lime'
                                  : 'border-line bg-surface hover:border-ink/25'
                              }`}
                            >
                              <AssetIcon symbol={c.symbol} size="sm" /> {c.symbol}
                            </button>
                          ))}
                        </div>
                        {selectedWithdrawReserve && (
                          <div className="mt-2 text-xs font-semibold text-muted">
                            Available: {formatSmartAmount(BigInt(selectedWithdrawReserve.collateralRaw), selectedWithdrawReserve.decimals)} {selectedWithdrawReserve.symbol}
                          </div>
                        )}
                      </div>
                      <div>
                        <label className="label mb-2 block" htmlFor="withdraw-amount">Amount to withdraw</label>
                        <div className="relative">
                          <input
                            id="withdraw-amount"
                            inputMode="decimal"
                            value={withdrawAmount}
                            onChange={(e) => setWithdrawAmount(sanitizeAmount(e.target.value))}
                            className="input h-12 pr-24 text-lg tnum"
                          />
                          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-extrabold text-muted">
                            {selectedWithdrawReserve?.symbol}
                          </span>
                        </div>
                        {selectedWithdrawReserve && (
                          <button
                            type="button"
                            onClick={() => setWithdrawAmount(formatUnits(BigInt(selectedWithdrawReserve.collateralRaw), selectedWithdrawReserve.decimals, Math.min(selectedWithdrawReserve.decimals, 7)))}
                            className="mt-2 text-xs font-bold text-muted underline underline-offset-2 hover:text-ink"
                          >
                            Withdraw all available
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {flowError && <Alert tone="danger" title="Repayment did not complete" className="mt-4">{flowError}</Alert>}
                {step === 'done' && result && (
                  <Alert tone="success" title="Repayment confirmed on-chain" className="mt-4">
                    <div className="mt-1 flex flex-wrap items-center gap-3">
                      <span>
                        Repaid {result.summary.repayAmount} USDC. Remaining debt: {result.summary.debtAfter} USDC.
                        {result.summary.withdrawAmountRaw ? ` Withdrew ${result.summary.withdrawAmount} ${result.summary.withdrawAssetSymbol}.` : ''}
                      </span>
                      <a href={result.tx.transaction.explorerUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-ink underline decoration-line underline-offset-4">
                        View transaction <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </Alert>
                )}

                <button
                  type="button"
                  onClick={() => void submitRepay()}
                  disabled={busy || insufficientUsdc || (mode === 'custom' && effectiveRepayRaw <= 0n) || !data.balances.usdcTrustline}
                  className="btn-primary mt-5 w-full py-4 text-lg"
                >
                  {busy ? <Spinner className="h-5 w-5" /> : <ArrowDownToLine className="h-5 w-5" />}
                  {busy ? STEP_LABEL[step] : mode === 'full' ? `Repay ${debtDisplay} USDC in full` : `Repay ${repayAmount || '0'} USDC`}
                </button>
                <div className="mt-3 flex items-start gap-2 text-xs font-medium leading-relaxed text-muted">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Interest accrues until the transaction is confirmed. The exact repayment amount is re-read from Blend when your transaction is prepared and simulated. A partial repayment leaves the remaining debt and collateral active under Blend's rules.</span>
                </div>
              </>
            )}
          </Card>

          {hasCollateral && (
            <Card className="p-5 sm:p-7">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="label">Collateral release</div>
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
                          setWithdrawOnlyAmount(formatUnits(BigInt(c.collateralRaw), c.decimals, Math.min(c.decimals, 7)));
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
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-extrabold text-muted">{selectedWithdrawOnly?.symbol}</span>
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
                  <a href={withdrawOnlyResult.transaction.explorerUrl} target="_blank" rel="noreferrer" className="font-bold underline underline-offset-2">
                    {withdrawOnlyResult.transaction.hash.slice(0, 10)}…
                  </a>
                  .
                </Alert>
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
                  <span className="flex items-center gap-2 font-extrabold"><AssetIcon symbol={c.symbol} size="sm" /> {c.symbol}</span>
                  <span className="text-right">
                    <span className="block font-extrabold tnum">{formatSmartAmount(BigInt(c.collateralRaw), c.decimals)}</span>
                    <span className="block text-xs font-semibold text-muted">{formatUsd(c.collateralValueUsd)}</span>
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2 font-extrabold"><Info className="h-4 w-4 text-brand dark:text-lime" /> How repayment works</div>
            <p className="mt-2 text-sm font-medium leading-relaxed text-muted">
              Repay sends USDC from your wallet to the Blend pool through the COLXPND adapter. Your liability updates on-chain immediately. Collateral stays in Blend until you withdraw it — or you can repay and withdraw in one transaction above.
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
