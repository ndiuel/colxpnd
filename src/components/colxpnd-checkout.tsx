'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  Layers,
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Store,
  Wallet,
} from 'lucide-react';
import type {
  BorrowQuote,
  PaymentIntent,
  PositionOverview,
  PreparedPayment,
  TransactionResult,
  UsdcPaymentQuote,
} from '@colxpnd/sdk';
import { useWallet } from './wallet-provider';
import { OnboardingActions } from './onboarding-actions';
import { AssetIcon } from './asset-icon';
import { Alert, HealthMeter, Pill, Spinner, StatusBadge } from './ui';
import { colxpnd, getErrorMessage, signSubmitAndWait } from '@/lib/sdk-client';
import { formatSmartAmount, formatUsd } from '@/lib/amount';

type FlowStep = 'idle' | 'preparing' | 'signing' | 'submitting' | 'confirming' | 'done';

const STEP_LABEL: Record<FlowStep, string> = {
  idle: 'Pay now',
  preparing: 'Preparing transaction…',
  signing: 'Confirm in your wallet…',
  submitting: 'Submitting to Stellar…',
  confirming: 'Confirming on-chain…',
  done: 'Payment confirmed',
};

function sanitizeAmount(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 7)}`;
}

export interface CheckoutApiTraceEvent {
  method: 'GET' | 'POST';
  path: string;
  label: string;
  ok: boolean;
  detail?: string;
}

export function ColxpndCheckout({
  paymentId,
  method,
  onPaid,
  onCancel,
  onTrace,
}: {
  paymentId: string;
  method: 'colxpnd' | 'usdc';
  onPaid?: (payment: PaymentIntent, tx?: TransactionResult) => void;
  onCancel?: () => void;
  onTrace?: (event: CheckoutApiTraceEvent) => void;
}) {
  const { address, connecting, connect, signTransaction } = useWallet();
  const [payment, setPayment] = useState<PaymentIntent | null>(null);
  const [paymentLoading, setPaymentLoading] = useState(true);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [positions, setPositions] = useState<PositionOverview | null>(null);
  const [positionsError, setPositionsError] = useState<string | null>(null);
  const [assetId, setAssetId] = useState('');
  const [collateralAmount, setCollateralAmount] = useState('0');
  const [collateralTouched, setCollateralTouched] = useState(false);
  const [prepared, setPrepared] = useState<PreparedPayment | null>(null);
  const [prepLoading, setPrepLoading] = useState(false);
  const [prepError, setPrepError] = useState<string | null>(null);
  const [step, setStep] = useState<FlowStep>('idle');
  const [flowError, setFlowError] = useState<string | null>(null);
  const [result, setResult] = useState<TransactionResult | null>(null);
  const [pollTick, setPollTick] = useState(0);
  const paidNotified = useRef(false);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;
  const onTraceRef = useRef(onTrace);
  onTraceRef.current = onTrace;

  // Reset when the payment intent changes.
  useEffect(() => {
    setPayment(null);
    setPositions(null);
    setAssetId('');
    setCollateralAmount('0');
    setCollateralTouched(false);
    setPrepared(null);
    setPrepError(null);
    setFlowError(null);
    setResult(null);
    setStep('idle');
    paidNotified.current = false;
  }, [paymentId]);

  const loadPayment = useCallback(async () => {
    setPaymentError(null);
    try {
      const fresh = await colxpnd.checkout.getPayment(paymentId);
      setPayment(fresh);
      onTraceRef.current?.({
        method: 'GET',
        path: `/api/v1/payments/${paymentId}/status`,
        label: 'Load payment status',
        ok: true,
        detail: `status=${fresh.status} · ${fresh.amount} USDC`,
      });
    } catch (err) {
      setPaymentError(getErrorMessage(err));
      onTraceRef.current?.({
        method: 'GET',
        path: `/api/v1/payments/${paymentId}/status`,
        label: 'Load payment status',
        ok: false,
        detail: getErrorMessage(err),
      });
    } finally {
      setPaymentLoading(false);
    }
  }, [paymentId]);

  useEffect(() => {
    setPaymentLoading(true);
    void loadPayment();
  }, [loadPayment]);

  // Fetch the user's live position when a wallet is connected.
  const loadPositions = useCallback(async () => {
    if (!address) {
      setPositions(null);
      return;
    }
    setPositionsError(null);
    try {
      const overview = await colxpnd.positions.get(address);
      setPositions(overview);
    } catch (err) {
      setPositionsError(getErrorMessage(err));
    }
  }, [address]);

  useEffect(() => {
    void loadPositions();
  }, [loadPositions]);

  // Poll while the intent is processing or the page was resumed mid-flight.
  useEffect(() => {
    if (!payment || (payment.status !== 'processing' && payment.status !== 'pending')) return;
    if (payment.status === 'pending' && step !== 'confirming') return;
    const timer = setInterval(() => {
      setPollTick((n) => n + 1);
      void loadPayment();
    }, 2500);
    return () => clearInterval(timer);
  }, [payment, step, loadPayment]);

  useEffect(() => {
    if (payment?.status === 'paid' && !paidNotified.current) {
      paidNotified.current = true;
      setStep('done');
      onPaidRef.current?.(payment);
    }
  }, [payment]);

  // Choose a sensible default collateral asset once positions load.
  useEffect(() => {
    if (!positions || assetId) return;
    const existing = positions.collateral[0];
    const withBalance = positions.supportedCollateral.filter((a) => BigInt(a.walletBalanceRaw) > 0n);
    const initial =
      positions.supportedCollateral.find((a) => a.assetId === existing?.assetId) ??
      withBalance.find((a) => !a.isUsdc) ??
      withBalance[0] ??
      positions.supportedCollateral[0];
    if (initial) setAssetId(initial.assetId);
  }, [positions, assetId]);

  const selectedAsset = useMemo(() => {
    if (!positions || !assetId) return null;
    return positions.supportedCollateral.find((a) => a.assetId === assetId) ?? null;
  }, [positions, assetId]);

  const usdcReserve = positions?.reserves.find((r) => r.isUsdc);

  // Auto-suggest collateral to target a comfortable health factor.
  useEffect(() => {
    if (method !== 'colxpnd' || !positions || !payment || !selectedAsset || !usdcReserve || collateralTouched) return;
    if (payment.status !== 'pending') return;
    const borrowUsd = Number(payment.amount) * usdcReserve.priceUsd;
    if (!(borrowUsd > 0)) return;
    const t = positions.totals;
    const newEffective = t.effectiveLiabilityUsd + borrowUsd / usdcReserve.lFactor;
    const neededLimit = 1.6 * newEffective;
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
  }, [method, positions, payment, selectedAsset, usdcReserve, collateralTouched]);

  // Debounced prepare when inputs are valid.
  useEffect(() => {
    if (!address || !positions || !payment || payment.status !== 'pending' || step === 'done') return;
    if (method === 'colxpnd') {
      if (!selectedAsset) return;
      if (!/^\d+(\.\d+)?$/.test(collateralAmount)) {
        setPrepError('Enter a valid collateral amount.');
        setPrepared(null);
        return;
      }
    }
    let cancelled = false;
    setPrepLoading(true);
    setPrepError(null);
    const timer = setTimeout(async () => {
      try {
        const fresh = await colxpnd.checkout.prepare({
          paymentId,
          wallet: address,
          method,
          collateralAsset: method === 'colxpnd' ? selectedAsset?.assetId : undefined,
          collateralAmount: method === 'colxpnd' ? collateralAmount || '0' : undefined,
        });
        if (!cancelled) {
          setPrepared(fresh);
          if (fresh.payment.status !== 'pending') setPayment(fresh.payment);
          onTraceRef.current?.({
            method: 'POST',
            path: `/api/v1/payments/${paymentId}/prepare`,
            label: 'Prepare unsigned transaction',
            ok: true,
            detail: `${method === 'colxpnd' ? 'Borrow & Pay' : 'USDC transfer'} · simulated on Stellar · returns XDR`,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setPrepared(null);
          setPrepError(getErrorMessage(err));
          onTraceRef.current?.({
            method: 'POST',
            path: `/api/v1/payments/${paymentId}/prepare`,
            label: 'Prepare unsigned transaction',
            ok: false,
            detail: getErrorMessage(err),
          });
        }
      } finally {
        if (!cancelled) setPrepLoading(false);
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, positions, payment?.id, payment?.status, payment?.amount, method, selectedAsset?.assetId, collateralAmount, paymentId, step]);

  const borrowQuote = prepared?.method === 'colxpnd' ? (prepared.quote as BorrowQuote) : null;
  const usdcQuote = prepared?.method === 'usdc' ? (prepared.quote as UsdcPaymentQuote) : null;
  const busy = step === 'preparing' || step === 'signing' || step === 'submitting' || step === 'confirming';
  const paid = payment?.status === 'paid' || step === 'done';
  const expired = payment?.status === 'expired' || (payment && payment.status === 'pending' && payment.expiresAtMs <= Date.now());
  const failed = payment?.status === 'failed';

  const executePayment = useCallback(async () => {
    if (!prepared || !address) return;
    setFlowError(null);
    setResult(null);
    try {
      setStep('preparing');
      const fresh = await colxpnd.checkout.prepare({
        paymentId,
        wallet: address,
        method,
        collateralAsset: method === 'colxpnd' ? selectedAsset?.assetId : undefined,
        collateralAmount: method === 'colxpnd' ? collateralAmount || '0' : undefined,
      });
      setPrepared(fresh);
      setStep('signing');
      const tx = await signSubmitAndWait({
        xdr: fresh.xdr,
        networkPassphrase: fresh.networkPassphrase,
        signTransaction,
        onHash: () => setStep('confirming'),
      });
      onTraceRef.current?.({
        method: 'POST',
        path: '/api/v1/transactions',
        label: 'Submit signed transaction',
        ok: tx.transaction.status === 'success',
        detail: `tx ${tx.transaction.hash.slice(0, 10)}…`,
      });
      if (tx.transaction.status !== 'success') {
        setStep('idle');
        setFlowError(tx.transaction.error || 'The transaction failed on Stellar. No payment was recorded.');
        return;
      }
      if (tx.payment?.status === 'paid') {
        setPayment(tx.payment);
        setResult(tx);
        setStep('done');
        onTraceRef.current?.({
          method: 'GET',
          path: `/api/v1/transactions/${tx.transaction.hash.slice(0, 10)}…`,
          label: 'Verify adapter + USDC events',
          ok: true,
          detail: 'payment marked paid · signed webhook queued',
        });
        await loadPositions();
        if (!paidNotified.current) {
          paidNotified.current = true;
          onPaidRef.current?.(tx.payment, tx);
        }
      } else {
        setResult(tx);
        setStep('idle');
        setFlowError(
          'Your transaction was confirmed on-chain, but COLXPND could not verify the payment event automatically yet. Refresh the payment status before retrying.',
        );
        await loadPayment();
      }
    } catch (err) {
      setStep('idle');
      setFlowError(getErrorMessage(err));
      void loadPayment();
    }
  }, [prepared, address, paymentId, method, selectedAsset, collateralAmount, signTransaction, loadPositions, loadPayment]);

  if (paymentLoading) {
    return (
      <div className="rounded-3xl border border-line bg-surface p-6">
        <div className="h-6 w-40 animate-pulse-soft rounded-full bg-line" />
        <div className="mt-4 h-28 animate-pulse-soft rounded-2xl bg-surface2" />
        <div className="mt-4 h-12 animate-pulse-soft rounded-full bg-surface2" />
      </div>
    );
  }

  if (paymentError || !payment) {
    return (
      <div className="rounded-3xl border border-line bg-surface p-6">
        <Alert tone="danger" title="Could not load this payment">
          {paymentError ?? 'Payment intent not found.'}
          <button type="button" onClick={() => void loadPayment()} className="btn-secondary btn-sm mt-3">
            <RefreshCw className="h-4 w-4" /> Try again
          </button>
        </Alert>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-surface shadow-soft">
      <div className="border-b border-line bg-surface2 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-ink text-paper dark:bg-lime/15 dark:text-lime">
              <Store className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="break-words text-lg font-extrabold leading-tight">{payment.merchant.name}</div>
              <div className="break-all text-sm font-semibold text-muted">Order {payment.orderId}</div>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-2xl font-extrabold tnum">{payment.amount} USDC</div>
            <div className="text-xs font-semibold text-muted">Pay with {method === 'colxpnd' ? 'COLXPND' : 'USDC'}</div>
          </div>
        </div>
        {payment.description && <div className="mt-3 text-sm font-medium text-muted">{payment.description}</div>}
      </div>

      <div className="p-5 sm:p-6">
        {paid ? (
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-ok/15">
              <CheckCircle2 className="h-8 w-8 text-ok" />
            </div>
            <h3 className="mt-4 text-3xl font-extrabold">Payment confirmed on-chain</h3>
            <p className="mx-auto mt-2 max-w-md text-[1rem] font-medium leading-relaxed text-muted">
              {payment.merchant.name} received {payment.amount} USDC for order {payment.orderId}. The merchant&apos;s order is marked paid only after on-chain verification.
            </p>
            {payment.txHash && (
              <a
                href={`https://stellar.expert/explorer/testnet/tx/${payment.txHash}`}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface2 px-4 py-2 font-mono text-xs font-semibold text-ink-soft transition hover:border-ink/25"
              >
                {payment.txHash.slice(0, 12)}…{payment.txHash.slice(-8)} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <div className="mt-4 flex items-center justify-center gap-2 text-sm font-bold text-ok">
              <ShieldCheck className="h-4 w-4" /> Verified against Stellar
            </div>
          </div>
        ) : expired ? (
          <div>
            <Alert tone="warn" title="This payment session expired">
              The 15-minute payment window has closed. Return to checkout to create a fresh order and quote.
            </Alert>
            {onCancel && (
              <button type="button" onClick={onCancel} className="btn-secondary mt-4 w-full">
                Back to cart
              </button>
            )}
          </div>
        ) : failed ? (
          <div>
            <Alert tone="danger" title="This payment attempt failed">
              {payment.txHash ? 'The on-chain transaction failed and no payment was recorded. ' : ''}
              Create a new checkout to try again.
            </Alert>
            {payment.txHash && (
              <a
                href={`https://stellar.expert/explorer/testnet/tx/${payment.txHash}`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold underline decoration-line underline-offset-4"
              >
                Inspect failed transaction <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {onCancel && (
              <button type="button" onClick={onCancel} className="btn-secondary mt-4 w-full">
                Back to cart
              </button>
            )}
          </div>
        ) : !address ? (
          <div>
            <div className="rounded-2xl border border-line bg-surface2 p-4">
              <div className="flex items-start gap-3">
                <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-brand dark:text-lime" />
                <div>
                  <div className="font-extrabold">Connect your Stellar wallet</div>
                  <p className="mt-1 text-sm font-medium leading-relaxed text-muted">
                    {method === 'colxpnd'
                      ? 'Choose eligible collateral and borrow USDC to pay this merchant in one atomic transaction. You sign every transaction yourself.'
                      : 'Pay directly from your wallet USDC balance. You sign the transaction yourself.'}
                  </p>
                </div>
              </div>
            </div>
            <button type="button" onClick={() => void connect()} disabled={connecting} className="btn-primary mt-5 w-full py-4 text-lg">
              {connecting ? <Spinner className="h-5 w-5" /> : <Wallet className="h-5 w-5" />}
              {connecting ? 'Connecting…' : 'Connect wallet to continue'}
            </button>
            <div className="mt-3 flex items-center justify-center gap-2 text-xs font-semibold text-muted">
              <LockKeyhole className="h-3.5 w-3.5" /> Non-custodial · No seed phrase required
            </div>
          </div>
        ) : positionsError ? (
          <Alert tone="danger" title="Could not load your wallet position">
            {positionsError}
            <button type="button" onClick={() => void loadPositions()} className="btn-secondary btn-sm mt-3">
              <RefreshCw className="h-4 w-4" /> Retry
            </button>
          </Alert>
        ) : !positions ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm font-bold text-muted">
            <Spinner /> Loading your live position…
          </div>
        ) : payment.status === 'processing' ? (
          <div className="py-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-warn/15">
              <Clock className="h-6 w-6 text-warn" />
            </div>
            <h3 className="mt-4 text-2xl font-extrabold">Confirming your payment on-chain</h3>
            <p className="mx-auto mt-2 max-w-md text-sm font-medium leading-relaxed text-muted">
              A signed transaction for this order is awaiting confirmation on Stellar. We will mark the order paid as soon as it is verified on-chain.
            </p>
            {payment.txHash && (
              <a
                href={`https://stellar.expert/explorer/testnet/tx/${payment.txHash}`}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2 font-mono text-xs font-semibold text-muted"
              >
                {payment.txHash.slice(0, 12)}… <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setPollTick((n) => n + 1);
                void loadPayment();
              }}
              className="btn-secondary btn-sm mt-5"
            >
              <RefreshCw className="h-4 w-4" /> Refresh status ({pollTick})
            </button>
          </div>
        ) : (
          <>
            {(!positions.balances.funded || (method === 'usdc' && !positions.balances.usdcTrustline)) && (
              <div className="mb-5">
                <OnboardingActions
                  wallet={address}
                  funded={positions.balances.funded}
                  usdcTrustline={positions.balances.usdcTrustline}
                  tone="compact"
                  onDone={async () => {
                    await new Promise((r) => setTimeout(r, 1200));
                    await loadPositions();
                  }}
                />
              </div>
            )}

            {method === 'colxpnd' ? (
              <div className="space-y-4">
                <div>
                  <div className="label mb-2">Collateral asset</div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {positions.supportedCollateral.map((asset) => {
                      const selected = selectedAsset?.assetId === asset.assetId;
                      return (
                        <button
                          key={asset.assetId}
                          type="button"
                          onClick={() => {
                            setAssetId(asset.assetId);
                            setCollateralTouched(false);
                          }}
                          className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${
                            selected ? 'border-ink bg-lime/20 shadow-soft dark:border-lime' : 'border-line bg-surface2 hover:border-ink/25'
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
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="checkout-collateral" className="label">Collateral to supply (optional)</label>
                    {selectedAsset && (
                      <button
                        type="button"
                        onClick={() => {
                          setCollateralAmount(selectedAsset.walletBalance);
                          setCollateralTouched(true);
                        }}
                        className="text-xs font-bold text-muted underline underline-offset-2 hover:text-ink"
                      >
                        Max: {selectedAsset.walletBalance} {selectedAsset.symbol}
                      </button>
                    )}
                  </div>
                  <div className="relative mt-2">
                    <input
                      id="checkout-collateral"
                      inputMode="decimal"
                      value={collateralAmount}
                      onChange={(e) => {
                        setCollateralAmount(sanitizeAmount(e.target.value));
                        setCollateralTouched(true);
                      }}
                      className="input h-14 pr-28 text-2xl font-extrabold tnum"
                    />
                    <span className="pointer-events-none absolute right-4 top-1/2 flex -translate-y-1/2 items-center gap-2 font-extrabold text-muted">
                      <AssetIcon symbol={selectedAsset?.symbol ?? ''} size="sm" /> {selectedAsset?.symbol}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted">
                    <span>Leave at 0 if you already have enough collateral supplied in Blend.</span>
                    {collateralTouched && (
                      <button type="button" onClick={() => setCollateralTouched(false)} className="rounded-full bg-lime/40 px-2 py-0.5 font-bold text-ink dark:bg-lime/15 dark:text-lime">
                        Auto-suggest
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-line bg-surface2 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <AssetIcon symbol="USDC" size="lg" />
                    <div className="min-w-0">
                      <div className="font-extrabold">Pay from wallet balance</div>
                      <div className="text-sm font-semibold text-muted">No borrowing, no collateral required.</div>
                    </div>
                  </div>
                  <div className="shrink-0 sm:text-right">
                    <div className="label">Your USDC</div>
                    <div className="text-xl font-extrabold tnum">{positions.balances.usdcBalance.toLocaleString('en-US', { maximumFractionDigits: 4 })}</div>
                  </div>
                </div>
              </div>
            )}

            {/* Quote */}
            <div className="mt-5 rounded-3xl border border-line bg-surface2 p-4">
              <div className="flex items-center justify-between">
                <div className="font-extrabold">Payment summary</div>
                {prepLoading ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-muted"><Spinner className="h-3.5 w-3.5" /> Simulating</span>
                ) : prepared ? (
                  <Pill tone="ok">Simulated on Stellar</Pill>
                ) : null}
              </div>

              {prepError && <Alert tone="warn" className="mt-3">{prepError}</Alert>}

              {prepared && borrowQuote && (
                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-2xl border border-line bg-surface p-3">
                      <div className="label">You borrow</div>
                      <div className="mt-1 text-xl font-extrabold tnum">{borrowQuote.borrow.amount} USDC</div>
                      <div className="text-xs font-semibold text-muted">{(borrowQuote.borrow.borrowApr).toFixed(2)}% APR · ≈ {formatUsd(borrowQuote.borrow.dailyInterestUsd)}/day</div>
                    </div>
                    <div className="rounded-2xl border border-line bg-surface p-3">
                      <div className="label">Collateral supplied</div>
                      <div className="mt-1 text-xl font-extrabold tnum">
                        {Number(borrowQuote.collateral.amount).toLocaleString('en-US', { maximumFractionDigits: 4 })} {borrowQuote.collateral.symbol}
                      </div>
                      <div className="text-xs font-semibold text-muted">{formatUsd(borrowQuote.collateral.valueUsd)} value</div>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-line bg-surface p-3.5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="label">Health factor after payment</div>
                        <div className="mt-0.5 text-sm font-semibold text-muted">
                          Before: {borrowQuote.position.healthFactorBefore === null ? 'No debt' : borrowQuote.position.healthFactorBefore.toFixed(2)}
                          {' '}→ After: {borrowQuote.position.healthFactorAfter === null ? 'No debt' : borrowQuote.position.healthFactorAfter.toFixed(2)}
                        </div>
                      </div>
                      <div className="w-full sm:w-48">
                        <HealthMeter value={borrowQuote.position.healthFactorAfter} />
                      </div>
                    </div>
                  </div>
                  {borrowQuote.warnings.map((w) => (
                    <Alert key={w} tone="warn">{w}</Alert>
                  ))}
                </div>
              )}

              {prepared && usdcQuote && (
                <div className="mt-4">
                  <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="label">You pay</div>
                      <div className="mt-1 text-xl font-extrabold tnum">{usdcQuote.amount} USDC</div>
                      <div className="text-xs font-semibold text-muted">From your wallet balance</div>
                    </div>
                    <div className="shrink-0 sm:text-right">
                      <div className="label">Balance after</div>
                      <div className="mt-1 text-lg font-extrabold tnum">
                        {Math.max(0, Number(usdcQuote.walletUsdcBalance) - Number(usdcQuote.amount)).toLocaleString('en-US', { maximumFractionDigits: 2 })} USDC
                      </div>
                    </div>
                  </div>
                  {usdcQuote.warnings.map((w) => (
                    <Alert key={w} tone="info" className="mt-3">{w}</Alert>
                  ))}
                </div>
              )}

              {!prepared && !prepError && !prepLoading && (
                <p className="mt-3 text-sm font-medium text-muted">Preparing a live simulation of your payment…</p>
              )}
            </div>

            {flowError && <Alert tone="danger" title="Payment did not complete" className="mt-4">{flowError}</Alert>}

            <button
              type="button"
              onClick={() => void executePayment()}
              disabled={busy || !prepared || prepLoading || Boolean(prepError)}
              className="btn-primary mt-5 w-full py-4 text-lg"
            >
              {busy ? <Spinner className="h-5 w-5" /> : <LockKeyhole className="h-5 w-5" />}
              {busy ? STEP_LABEL[step] : method === 'colxpnd' ? `Pay ${payment.amount} USDC with COLXPND` : `Pay ${payment.amount} USDC from wallet`}
            </button>
            <div className="mt-3 flex items-start gap-2 text-xs font-medium leading-relaxed text-muted">
              {method === 'colxpnd' ? (
                <>
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    You will sign one transaction in your wallet. Borrowing and merchant settlement are atomic: if the merchant payment fails, no debt is created and no collateral moves. Borrowing creates debt that accrues interest and may be liquidated if your health factor falls below 1.00.
                  </span>
                </>
              ) : (
                <>
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>You will sign one USDC transfer in your wallet. The order is marked paid only after the transfer is verified on-chain.</span>
                </>
              )}
            </div>
            {payment.status !== 'pending' && !busy && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-muted">
                <span>Status: <StatusBadge status={payment.status} /></span>
                <button type="button" onClick={() => void loadPayment()} className="font-bold underline underline-offset-2 hover:text-ink">Refresh status</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
