import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, ExternalLink, ShieldCheck, Store } from 'lucide-react';
import { getStoreOrderByRef } from '@/lib/services/dashboard';
import { fetchChainTransaction } from '@/lib/stellar/tx';
import { getConfig } from '@/lib/config';
import { Card, Pill, StatusBadge } from '@/components/ui';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Order receipt — Northstar Supply Co.',
};

export default async function OrderPage({ params }: { params: Promise<{ orderRef: string }> }) {
  const { orderRef } = await params;
  const data = getStoreOrderByRef(decodeURIComponent(orderRef));
  if (!data) notFound();
  const c = getConfig();
  const { order, merchant, payment } = data;

  let chain: { status: string; ledger?: number | null } | null = null;
  if (payment?.txHash) {
    try {
      const res = await fetchChainTransaction(payment.txHash);
      chain = { status: res.status, ledger: res.ledger ?? null };
    } catch {
      chain = { status: 'UNKNOWN', ledger: null };
    }
  }
  const paid = payment?.status === 'paid';
  const failed = payment?.status === 'failed';
  const pending = payment?.status === 'pending' || payment?.status === 'processing';
  const verified = paid && chain ? chain.status === 'SUCCESS' : null;

  return (
    <div className="page-wrap pt-8 sm:pt-10">
      <Link href="/store" className="inline-flex items-center gap-1.5 text-sm font-bold text-muted transition hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Back to store
      </Link>

      <div className="mx-auto mt-5 max-w-3xl">
        <Card className="overflow-hidden">
          <div className="border-b border-line bg-surface2 px-6 py-6 sm:px-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink text-paper dark:bg-lime dark:text-ink"><Store className="h-4 w-4" /></span>
                  <div>
                    <div className="font-extrabold leading-tight">{merchant.name}</div>
                    <div className="text-xs font-semibold text-muted">Demo order receipt</div>
                  </div>
                </div>
                <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">Order {order.orderRef}</h1>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusBadge status={order.status} />
                  {verified === true && <Pill tone="ok"><ShieldCheck className="h-3.5 w-3.5" /> Verified on-chain</Pill>}
                  {verified === false && <Pill tone="danger">Chain status {chain?.status}</Pill>}
                  {payment && <Pill>{payment.amount} USDC</Pill>}
                </div>
              </div>
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-surface shadow-soft">
                {paid ? <CheckCircle2 className="h-8 w-8 text-ok" /> : failed ? <span className="text-2xl">!</span> : <Clock className="h-7 w-7 text-warn" />}
              </div>
            </div>
          </div>

          <div className="px-6 py-6 sm:px-8">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-line bg-surface2 p-4">
                <div className="label">Placed</div>
                <div className="mt-1 font-extrabold">{new Date(order.createdAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</div>
              </div>
              <div className="rounded-2xl border border-line bg-surface2 p-4">
                <div className="label">Merchant wallet</div>
                <div className="mt-1 break-all font-mono text-xs font-semibold text-ink-soft">{merchant.walletAddress}</div>
              </div>
            </div>

            <div className="mt-6">
              <div className="label mb-3">Items</div>
              <div className="divide-y divide-line rounded-2xl border border-line">
                {order.items.map((item) => (
                  <div key={item.productId} className="flex items-start justify-between gap-4 px-4 py-3.5">
                    <div>
                      <div className="font-extrabold">{item.name}</div>
                      <div className="text-xs font-semibold text-muted">Qty {item.quantity} · ${item.unitPriceUsd} each</div>
                    </div>
                    <div className="font-extrabold tnum">${item.lineTotal}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-baseline justify-between rounded-2xl bg-ink px-4 py-3.5 text-paper dark:bg-lime dark:text-ink">
                <span className="font-extrabold">Total paid</span>
                <span className="text-xl font-extrabold tnum">{order.amount} USDC</span>
              </div>
            </div>

            {payment && (
              <div className="mt-6 rounded-2xl border border-line bg-surface2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="label">Payment details</div>
                  <StatusBadge status={payment.status} />
                </div>
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <dt className="font-semibold text-muted">Payment intent</dt>
                    <dd className="font-mono text-xs font-semibold">{payment.id}</dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <dt className="font-semibold text-muted">Customer wallet</dt>
                    <dd className="break-all font-mono text-xs font-semibold">{payment.customerWallet ?? '—'}</dd>
                  </div>
                  {payment.txHash && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-muted">Transaction</dt>
                      <dd>
                        <a href={`${c.explorerBaseUrl}/tx/${payment.txHash}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-mono text-xs font-bold underline decoration-line underline-offset-4 hover:decoration-brand">
                          {payment.txHash.slice(0, 16)}… <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </dd>
                    </div>
                  )}
                  {chain?.ledger != null && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="font-semibold text-muted">Confirmed at ledger</dt>
                      <dd className="font-bold tnum">{chain.ledger}</dd>
                    </div>
                  )}
                </dl>
                {pending && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2 text-xs font-semibold text-muted">
                    <span>Waiting for on-chain confirmation. Paid status is applied only after verification.</span>
                    <a href="" className="font-bold underline underline-offset-2 hover:text-ink">Refresh</a>
                  </div>
                )}
                {failed && payment.txHash && (
                  <div className="mt-3 rounded-xl border border-danger/25 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
                    This transaction failed on Stellar. The order is not paid and no debt was created.
                  </div>
                )}
              </div>
            )}

            <div className="mt-6 flex flex-wrap gap-2">
              <Link href="/store" className="btn-primary">Keep shopping <ArrowRight className="h-4 w-4" /></Link>
              <Link href="/" className="btn-secondary">Open dashboard</Link>
              <Link href="/merchant" className="btn-secondary">Merchant dashboard</Link>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
