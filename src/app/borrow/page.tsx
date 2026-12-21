'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  ExternalLink,
  Info,
  Layers,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Wallet,
} from 'lucide-react';
import { useWallet } from '@/components/wallet-provider';
import { ConnectPrompt } from '@/components/connect-prompt';
import { OnboardingActions } from '@/components/onboarding-actions';
import { AssetIcon } from '@/components/asset-icon';
import { Alert, Card, HealthMeter, Pill, SectionHeading, Spinner } from '@/components/ui';
import { usePositions } from '@/lib/client/use-positions';
import { colxpnd, getErrorMessage, signSubmitAndWait } from '@/lib/sdk-client';
import { formatSmartAmount, formatUsd } from '@/lib/amount';
import type { BorrowQuote, TransactionResult } from '@colxpnd/sdk';

type Step = 'idle' | 'preparing' | 'signing' | 'submitting' | 'confirming' | 'done';

const STEP_LABEL: Record<Step, string> = {
  idle: 'Borrow USDC',
  preparing: 'Building transaction…',
  signing: 'Confirm in wallet…',
  submitting: 'Submitting to Stellar…',
  confirming: 'Confirming on-chain…',
  done: 'Borrow complete',
};

function sanitizeAmount(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 7)}`;
}

function isPositiveAmount(value: string): boolean {
  return /^\d+(\.\d+)?$/.test(value) && Number(value) > 0;
}

export default function BorrowPage() {
  const { address, signTransaction } = useWallet();
  const { data, loading, error, refresh } = usePositions(address);

  const [assetId, setAssetId] = useState<string>('');
  const [borrowAmount, setBorrowAmount] = useState('');
  const [collateralAmount, setCollateralAmount] = useState('0');
  const [collateralTouched, setCollateralTouched] = useState(false);
  const [quote, setQuote] = useState<BorrowQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>('idle');
  const [flowError, setFlowError] = useState<string | null>(null);
  const [result, setResult] = useState<TransactionResult | null>(null);
  const [airdropHint, setAirdropHint] = useState(false);

  const selectedAsset = useMemo(() => {
    if (!data) return null;
    return data.supportedCollateral.find((a) => a.assetId === assetId) ?? data.supportedCollateral[0] ?? null;
  }, [data, assetId]);

  useEffect(() => {
    if (!data) return;
    if (!assetId) {
      const fromQuery = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('asset') : null;
      const initial = data.supportedCollateral.find((a) => a.assetId === fromQuery) ?? data.supportedCollateral[0];
      if (initial) setAssetId(initial.assetId);
    }
  }, [data, assetId]);

  const usdc = data?.reserves.find((r) => r.isUsdc);

  // Suggest enough collateral for a comfortable target health factor.
  useEffect(() => {
    if (!data || !selectedAsset || collateralTouched) return;
    if (!isPositiveAmount(borrowAmount) || !usdc) {
      if (!isPositiveAmount(borrowAmount)) setCollateralAmount('0');
      return;
    }
    const borrowUsd = Number(borrowAmount) * usdc.priceUsd;
    const t = data.totals;
    const newEffective = t.effectiveLiabilityUsd + borrowUsd / usdc.lFactor;
    const targetHf = 1.6;
    const neededLimit = targetHf * newEffective;
    const extraLimit = Math.max(0, neededLimit - t.borrowLimitUsd);
    const extraValue = extraLimit / selectedAsset.cFactor;
    let suggested = selectedAsset.priceUsd > 0 ? extraValue / selectedAsset.priceUsd : 0;
    const walletBalance = Number(selectedAsset.walletBalanceRaw) / 10 ** selectedAsset.decimals;
    if (suggested > walletBalance) suggested = walletBalance;
    if (suggested <= 0) {
      setCollateralAmount('0');
    } else {
      const rounded = Math.ceil(suggested * 10000) / 10000;
      setCollateralAmount(String(Number(rounded.toFixed(4))));
    }
  }, [borrowAmount, selectedAsset, usdc, data, collateralTouched]);

  // Debounced quote.
  useEffect(() => {
    if (!address || !selectedAsset) return;
    if (!isPositiveAmount(borrowAmount)) {
      setQuote(null);
      setQuoteError(null);
      setQuoteLoading(false);
      return;
    }
    if (collateralAmount !== '' && !/^\d+(\.\d+)?$/.test(collateralAmount)) {
      setQuoteError('Enter a valid collateral amount.');
      setQuote(null);
      return;
    }
    let cancelled = false;
    setQuoteLoading(true);
    setQuoteError(null);
    const timer = setTimeout(async () => {
      try {
        const fresh = await colxpnd.borrowing.quote({
          wallet: address,
          collateralAsset: selectedAsset.assetId,
          collateralAmount: collateralAmount || '0',
          borrowAmount,
        });
        if (!cancelled) {
          setQuote(fresh);
          setQuoteError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setQuote(null);
          setQuoteError(getErrorMessage(err));
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [address, selectedAsset, borrowAmount, collateralAmount]);

  const busy = step === 'preparing' || step === 'signing' || step === 'submitting' || step === 'confirming';

  const executeBorrow = useCallback(async () => {
    if (!quote || !address) return;
    setFlowError(null);
    setResult(null);
    try {
      setStep('preparing');
      const prepared = await colxpnd.borrowing.prepare({ quoteId: quote.id });
      setStep('signing');
      const res = await signSubmitAndWait({
        xdr: prepared.xdr,
        networkPassphrase: prepared.networkPassphrase,
        signTransaction,
        onHash: () => setStep('confirming'),
      });
      if (res.transaction.status === 'success') {
        setStep('done');
        setResult(res);
        setAirdropHint(true);
      } else {
        setStep('idle');
        setFlowError(res.transaction.error || 'The transaction did not confirm successfully on Stellar.');
      }
      await refresh();
    } catch (err) {
      setStep('idle');
      setFlowError(getErrorMessage(err));
    }
  }, [quote, address, signTransaction, refresh]);

  if (!address) return <ConnectPrompt title="Connect your wallet to borrow USDC" />;

  if (error && !data) {
    return (
      <div className="page-wrap pt-10">
        <Alert tone="danger" title="Could not load your borrowing position">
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
          <div className="h-[560px] animate-pulse-soft rounded-3xl border border-line bg-surface lg:col-span-2" />
          <div className="h-[420px] animate-pulse-soft rounded-3xl border border-line bg-surface" />
        </div>
      </div>
    );
  }

  const t = data.totals;
  const existingCollateralForSelected = data.collateral.find((c) => c.assetId === selectedAsset?.assetId);
  const hfAfter = quote?.position.healthFactorAfter ?? null;
  const canBorrow = Boolean(quote) && !busy && !quoteError && data.balances.usdcTrustline;

  return (
    <div className="page-wrap pt-6 sm:pt-8">
      <SectionHeading
        eyebrow="Borrow"
        title="Turn collateral into spending power"
        description="Supply eligible collateral to Blend and borrow USDC. Nothing is sold, and you choose where the USDC goes."
        actions={
          <button type="button" onClick={() => void refresh()} disabled={loading} className="btn-secondary btn-sm">
            {loading ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Refresh
          </button>
        }
      />

      {(!data.balances.funded || !data.balances.usdcTrustline) && (
        <Card className="mb-5 border-lime/60 p-5">
          <div className="mb-4 flex items-center gap-2 text-lg font-extrabold">
            <Sparkles className="h-5 w-5 text-brand dark:text-lime" /> Finish testnet wallet setup
          </div>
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
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {/* Destination choice */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-start gap-3 rounded-3xl border-2 border-ink bg-surface p-4 shadow-soft dark:border-lime">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lime text-ink"><Wallet className="h-5 w-5" /></span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-extrabold">Quick Borrow <CheckCircle2 className="h-4 w-4 text-ok" /></div>
                <div className="mt-0.5 text-sm font-medium leading-snug text-muted">Borrowed USDC arrives in your wallet.</div>
              </div>
            </div>
            <Link href="/store" className="group flex items-start gap-3 rounded-3xl border border-line bg-surface p-4 transition hover:-translate-y-0.5 hover:border-ink/30 hover:shadow-soft">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink text-paper transition group-hover:bg-brand dark:bg-lime dark:text-ink"><Store className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 font-extrabold">Pay with COLXPND <ArrowUpRight className="h-4 w-4 text-muted transition group-hover:text-ink" /></div>
                <div className="mt-0.5 text-sm font-medium leading-snug text-muted">Borrow and pay a merchant atomically at checkout.</div>
              </div>
            </Link>
          </div>

          <Card className="p-5 sm:p-7">
            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor="borrow-amount" className="label">You borrow</label>
                <div className="relative mt-2">
                  <input
                    id="borrow-amount"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    value={borrowAmount}
                    onChange={(e) => {
                      setBorrowAmount(sanitizeAmount(e.target.value));
                      setAirdropHint(false);
                      if (step === 'done') {
                        setStep('idle');
                        setResult(null);
                      }
                    }}
                    className="input h-16 pr-24 text-3xl font-extrabold tnum"
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 flex -translate-y-1/2 items-center gap-2 text-base font-extrabold text-muted">
                    <AssetIcon symbol="USDC" size="sm" /> USDC
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {['10', '25', '50', '100'].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        setBorrowAmount(v);
                        setAirdropHint(false);
                        if (step === 'done') {
                          setStep('idle');
                          setResult(null);
                        }
                      }}
                      className="rounded-full border border-line bg-surface2 px-3 py-1 text-sm font-bold text-ink-soft transition hover:border-ink/30 hover:text-ink"
                    >
                      ${v}
                    </button>
                  ))}
                  <span className="ml-auto self-center text-xs font-semibold text-muted">
                    Available: {t.borrowingCapacityUsdc.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDC
                  </span>
                </div>
              </div>

              <div>
                <label htmlFor="collateral-amount" className="label">
                  {existingCollateralForSelected && existingCollateralForSelected.collateralRaw !== '0'
                    ? 'Add collateral (optional)'
                    : 'Supply collateral'}
                </label>
                <div className="relative mt-2">
                  <input
                    id="collateral-amount"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    value={collateralAmount}
                    onChange={(e) => {
                      setCollateralAmount(sanitizeAmount(e.target.value));
                      setCollateralTouched(true);
                    }}
                    className="input h-16 pr-28 text-3xl font-extrabold tnum"
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 flex -translate-y-1/2 items-center gap-2 text-base font-extrabold text-muted">
                    <AssetIcon symbol={selectedAsset?.symbol ?? ''} size="sm" /> {selectedAsset?.symbol}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
                  {selectedAsset && (
                    <>
                      <span>Wallet: {selectedAsset.walletBalance} {selectedAsset.symbol}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setCollateralAmount(selectedAsset.walletBalance);
                          setCollateralTouched(true);
                        }}
                        className="rounded-full border border-line px-2.5 py-1 font-bold text-ink-soft transition hover:border-ink/30"
                      >
                        Max
                      </button>
                      {collateralTouched && (
                        <button
                          type="button"
                          onClick={() => setCollateralTouched(false)}
                          className="rounded-full bg-lime/40 px-2.5 py-1 font-bold text-ink"
                        >
                          Auto-suggest
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-6">
              <div className="label mb-2">Collateral asset</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {data.supportedCollateral.map((asset) => {
                  const selected = selectedAsset?.assetId === asset.assetId;
                  const existing = data.collateral.find((c) => c.assetId === asset.assetId);
                  return (
                    <button
                      key={asset.assetId}
                      type="button"
                      onClick={() => {
                        setAssetId(asset.assetId);
                        setCollateralTouched(false);
                      }}
                      className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${
                        selected
                          ? 'border-ink bg-lime/20 shadow-soft dark:border-lime'
                          : 'border-line bg-surface2 hover:border-ink/25'
                      }`}
                    >
                      <AssetIcon symbol={asset.symbol} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold">{asset.symbol}</span>
                          <span className="text-xs font-bold text-muted">{formatUsd(asset.priceUsd)}</span>
                        </div>
                        <div className="truncate text-xs font-semibold text-muted">
                          {(asset.cFactor * 100).toFixed(0)}% collateral factor · {asset.walletBalance} in wallet
                          {existing && existing.collateralRaw !== '0' ? ` · ${existing.collateral.toLocaleString('en-US', { maximumFractionDigits: 4 })} supplied` : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
              {existingCollateralForSelected && existingCollateralForSelected.collateralRaw !== '0' && (
                <p className="mt-2 text-xs font-semibold text-muted">
                  You already have {existingCollateralForSelected.collateral.toLocaleString('en-US', { maximumFractionDigits: 4 })} {existingCollateralForSelected.symbol} supplied as collateral. Leave the amount at 0 to borrow against it.
                </p>
              )}
            </div>

            {/* Quote summary */}
            <div className="mt-6 rounded-3xl border border-line bg-surface2 p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <div className="text-lg font-extrabold">Borrowing quote</div>
                {quoteLoading ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-muted"><Spinner className="h-3.5 w-3.5" /> Updating</span>
                ) : quote ? (
                  <Pill tone="ok">Live estimate</Pill>
                ) : (
                  <Pill>Waiting for amount</Pill>
                )}
              </div>

              {!isPositiveAmount(borrowAmount) && !quoteError && (
                <p className="mt-3 text-sm font-medium leading-relaxed text-muted">
                  Enter how much USDC you want to borrow. We will estimate the collateral required to keep a comfortable health factor, and you can adjust it.
                </p>
              )}

              {quoteError && (
                <Alert tone="warn" className="mt-3">{quoteError}</Alert>
              )}

              {quote && (
                <div className="mt-4 space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl border border-line bg-surface p-3.5">
                      <div className="label">Borrow APR</div>
                      <div className="mt-1 text-xl font-extrabold tnum">{quote.borrow.borrowApr.toFixed(2)}%</div>
                      <div className="text-xs font-semibold text-muted">≈ {formatUsd(quote.borrow.dailyInterestUsd)} / day</div>
                    </div>
                    <div className="rounded-2xl border border-line bg-surface p-3.5">
                      <div className="label">Collateral supplied</div>
                      <div className="mt-1 text-xl font-extrabold tnum">
                        {Number(quote.collateral.amount).toLocaleString('en-US', { maximumFractionDigits: 4 })} {quote.collateral.symbol}
                      </div>
                      <div className="text-xs font-semibold text-muted">{formatUsd(quote.collateral.valueUsd)} value</div>
                    </div>
                    <div className="rounded-2xl border border-line bg-surface p-3.5">
                      <div className="label">Capacity after</div>
                      <div className="mt-1 text-xl font-extrabold tnum">
                        {quote.position.borrowingCapacityUsdcAfter.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDC
                      </div>
                      <div className="text-xs font-semibold text-muted">Remaining borrowing power</div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-line bg-surface p-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="label">Health factor after this borrow</div>
                        <div className="mt-1 text-sm font-semibold text-muted">
                          Before: {quote.position.healthFactorBefore === null ? 'No debt' : quote.position.healthFactorBefore.toFixed(2)}
                          {' '}→ After: {hfAfter === null ? 'No debt' : hfAfter.toFixed(2)}
                        </div>
                      </div>
                      <div className="w-full sm:w-56">
                        <HealthMeter value={hfAfter} />
                      </div>
                    </div>
                  </div>

                  {quote.warnings.map((w) => (
                    <Alert key={w} tone="warn">{w}</Alert>
                  ))}
                </div>
              )}
            </div>

            {!data.balances.usdcTrustline && (
              <Alert tone="info" className="mt-4">
                Enable a USDC trustline above before borrowing — your wallet needs it to receive USDC.
              </Alert>
            )}

            {flowError && (
              <Alert tone="danger" title="Borrow did not complete" className="mt-4">{flowError}</Alert>
            )}

            {step === 'done' && result && (
              <Alert tone="success" title="USDC borrowed successfully" className="mt-4">
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <span>
                    Borrowed {borrowAmount} USDC. {collateralAmount !== '0' ? `${collateralAmount} ${selectedAsset?.symbol} was supplied to Blend in the same transaction.` : 'Your existing collateral backs this loan.'}
                  </span>
                  <a href={result.transaction.explorerUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-ink underline decoration-line underline-offset-4">
                    View transaction <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </Alert>
            )}

            <button
              type="button"
              onClick={() => void executeBorrow()}
              disabled={!canBorrow}
              className="btn-primary mt-5 w-full py-4 text-lg"
            >
              {busy ? <Spinner className="h-5 w-5" /> : <Banknote className="h-5 w-5" />}
              {busy ? STEP_LABEL[step] : step === 'done' ? 'Borrow again' : quote ? `Borrow ${quote.borrow.amount} USDC` : 'Borrow USDC'}
            </button>
            <div className="mt-3 flex items-start gap-2 text-xs font-medium leading-relaxed text-muted">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Borrowing creates a debt that accrues interest. Your collateral can be liquidated by Blend if its value falls below the required threshold. The quote is an estimate; your transaction is re-simulated against live pool state before signing.
              </span>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <div className="label">Current position</div>
              <Pill tone={t.healthFactor === null ? 'neutral' : t.healthFactor < 1.25 ? 'danger' : 'ok'}>
                {t.healthFactor === null ? 'No debt' : t.healthFactor < 1.25 ? 'At risk' : t.healthFactor < 1.75 ? 'Watch' : 'Healthy'}
              </Pill>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-surface2 p-3.5">
                <div className="label">Collateral</div>
                <div className="mt-1 text-xl font-extrabold tnum">{formatUsd(t.collateralValueUsd)}</div>
              </div>
              <div className="rounded-2xl bg-surface2 p-3.5">
                <div className="label">Debt</div>
                <div className="mt-1 text-xl font-extrabold tnum">{formatUsd(t.liabilityValueUsd)}</div>
              </div>
              <div className="rounded-2xl bg-surface2 p-3.5">
                <div className="label">Borrow limit</div>
                <div className="mt-1 text-xl font-extrabold tnum">{formatUsd(t.borrowLimitUsd)}</div>
              </div>
              <div className="rounded-2xl bg-surface2 p-3.5">
                <div className="label">Capacity</div>
                <div className="mt-1 text-xl font-extrabold tnum">{t.borrowingCapacityUsdc.toLocaleString('en-US', { maximumFractionDigits: 2 })}</div>
                <div className="text-xs font-semibold text-muted">USDC</div>
              </div>
            </div>
            <div className="mt-4">
              <div className="label mb-2">Health factor</div>
              <HealthMeter value={t.healthFactor} />
            </div>
            <Link href="/repay" className="btn-secondary mt-5 w-full">
              <ArrowDownToLineIcon /> Manage debt & collateral
            </Link>
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2 text-lg font-extrabold"><Layers className="h-5 w-5 text-brand dark:text-lime" /> How it works</div>
            <ol className="mt-4 space-y-4 text-[0.95rem] font-medium leading-relaxed text-muted">
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-extrabold text-paper dark:bg-lime dark:text-ink">1</span>
                <span>Your selected collateral is supplied to Blend as collateral in the same transaction as the borrow.</span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-extrabold text-paper dark:bg-lime dark:text-ink">2</span>
                <span>Blend checks its own oracle, collateral factor, liability factor, liquidity and health factor.</span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-extrabold text-paper dark:bg-lime dark:text-ink">3</span>
                <span>Borrowed USDC is transferred from the Blend pool to your wallet. Repay any time from the Repay page.</span>
              </li>
            </ol>
          </Card>

          <Link href="/store" className="group block rounded-3xl border border-line bg-ink p-5 text-paper shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift dark:bg-[#0e1215]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-lime">Pay with COLXPND</span>
              <Store className="h-5 w-5 text-lime" />
            </div>
            <div className="mt-3 text-2xl font-extrabold leading-tight">Want the USDC to go straight to a merchant?</div>
            <div className="mt-2 text-sm font-medium leading-relaxed text-paper/65">
              At checkout, COLXPND borrows and pays the merchant in one atomic transaction. If payment fails, no debt is created.
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-lime">Open demo store <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" /></div>
          </Link>

          <div className="surface-note">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-ink"><Info className="h-4 w-4" /> Live data</span>
            <div className="mt-1">Quotes use real Blend pool reserves, live oracle prices and your on-chain position. Nothing here is a simulated balance.</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ArrowDownToLineIcon() {
  return <ShieldCheck className="h-4 w-4" />;
}
