'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CircleDollarSign, Clock, LockKeyhole, ShieldCheck, Store, Zap } from 'lucide-react';
import type { PublicPaymentIntent } from '@/lib/services/payments';
import { ColxpndCheckout } from './colxpnd-checkout';
import { CopyButton } from './copy-button';
import { Card, Pill } from './ui';
import { formatUsd } from '@/lib/amount';

export function HostedPayment({ payment }: { payment: PublicPaymentIntent }) {
  const [method, setMethod] = useState<'colxpnd' | 'usdc'>('colxpnd');

  return (
    <div className="page-wrap pt-8 sm:pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="lime"><Store className="h-3.5 w-3.5" /> Hosted payment link</Pill>
            <Pill>No integration code needed</Pill>
          </div>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">Pay {payment.merchant.name}</h1>
          <p className="mt-2 max-w-2xl text-[1.02rem] font-medium leading-relaxed text-muted">
            This checkout page was created from a COLXPND payment intent. Choose how to pay, connect your own wallet, and sign the transaction yourself.
          </p>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2 text-xs font-bold text-muted sm:rounded-full">
          <span className="inline-flex items-center gap-2">
            <LockKeyhole className="h-4 w-4 shrink-0 text-ok" /> Non-custodial
          </span>
          <CopyButton value={payment.checkoutUrl} label="Copy pay link" />
        </div>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
        <div className="space-y-4">
          <Card className="p-5 sm:p-6">
            <div className="label">Payment method</div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setMethod('colxpnd')}
                className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                  method === 'colxpnd' ? 'border-ink bg-lime/20 shadow-soft dark:border-lime' : 'border-line bg-surface2 hover:border-ink/25'
                }`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink text-lime dark:bg-lime dark:text-ink">
                  <Zap className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-extrabold">Pay with COLXPND</span>
                  <span className="mt-0.5 block text-xs font-semibold leading-snug text-muted">
                    Borrow USDC against Blend collateral and pay in one atomic transaction.
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setMethod('usdc')}
                className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                  method === 'usdc' ? 'border-ink bg-lime/20 shadow-soft dark:border-lime' : 'border-line bg-surface2 hover:border-ink/25'
                }`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2775CA] text-white">
                  <CircleDollarSign className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-extrabold">Pay with USDC</span>
                  <span className="mt-0.5 block text-xs font-semibold leading-snug text-muted">
                    Send USDC directly from your wallet balance to the merchant.
                  </span>
                </span>
              </button>
            </div>
          </Card>

          <ColxpndCheckout paymentId={payment.id} method={method} />
        </div>

        <div className="space-y-4">
          <Card className="p-5 sm:p-6">
            <div className="label">Order summary</div>
            <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="break-words text-2xl font-extrabold">{payment.merchant.name}</div>
                <div className="mt-0.5 break-all text-sm font-semibold text-muted">Order {payment.orderId}</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-3xl font-extrabold tnum">{payment.amount} <span className="text-sm font-bold text-muted">USDC</span></div>
                <div className="text-xs font-semibold text-muted">≈ {formatUsd(Number(payment.amount))}</div>
              </div>
            </div>
            {payment.description && <p className="mt-3 text-sm font-medium text-muted">{payment.description}</p>}
            <div className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="shrink-0 font-semibold text-muted">Payment intent</span>
                <span className="min-w-0 break-all font-mono text-xs font-semibold text-ink-soft">{payment.id}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="shrink-0 font-semibold text-muted">Expires</span>
                <span className="inline-flex items-center gap-1.5 font-bold text-ink-soft">
                  <Clock className="h-3.5 w-3.5" /> {new Date(payment.expiresAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="shrink-0 font-semibold text-muted">Settlement</span>
                <span className="inline-flex items-center gap-1.5 text-right font-bold text-ok">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" /> Adapter + USDC verified on-chain
                </span>
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <div className="font-extrabold">How this hosted link works</div>
            <ol className="mt-3 space-y-3 text-sm font-medium leading-relaxed text-muted">
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-extrabold text-paper dark:bg-lime dark:text-ink">1</span>
                <span>The merchant&apos;s server called <code className="font-mono text-xs">POST /api/v1/payments</code> with its API key and received this payment&apos;s <code className="font-mono text-xs">checkoutUrl</code>.</span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-extrabold text-paper dark:bg-lime dark:text-ink">2</span>
                <span>You connect a wallet and sign one unsigned Soroban transaction prepared by the public API.</span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-extrabold text-paper dark:bg-lime dark:text-ink">3</span>
                <span>COLXPND verifies the adapter event and USDC transfer on-chain, marks the order paid and sends a signed webhook.</span>
              </li>
            </ol>
            <Link href="/developers" className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-ink underline decoration-line underline-offset-4 hover:decoration-brand">
              Build with the COLXPND API
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
