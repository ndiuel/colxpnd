import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  ExternalLink,
  RefreshCw,
  ReceiptText,
  ShieldCheck,
  Store,
  Webhook,
  XCircle,
} from 'lucide-react';
import { getMerchantDashboard } from '@/lib/services/dashboard';
import { getDemoMerchant } from '@/lib/services/merchants';
import { Card, EmptyState, Pill, StatusBadge } from '@/components/ui';
import { CopyButton } from '@/components/copy-button';
import { formatSmartAmount, formatUsd, shortAddress } from '@/lib/amount';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Merchant dashboard',
  description: 'Track COLXPND payments, orders and on-chain settlement for the demo merchant.',
};

function safePayload(raw: string): { type?: string; data?: { orderId?: string; amount?: string; txHash?: string } } {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export default async function MerchantPage() {
  const merchant = getDemoMerchant();
  if (!merchant) {
    return (
      <div className="page-wrap pt-10">
        <EmptyState
          icon={<Store className="h-5 w-5" />}
          title="Demo merchant is not seeded yet"
          action={<code className="rounded-full bg-ink px-4 py-2 font-mono text-sm text-paper">npm run seed</code>}
        >
          Run the database migration and seed script to create the demo merchant workspace, or create a merchant with the API.
        </EmptyState>
      </div>
    );
  }

  const dashboard = await getMerchantDashboard(merchant.id);
  if (!dashboard) {
    return (
      <div className="page-wrap pt-10">
        <EmptyState title="Merchant not found">Run npm run seed to create the demo merchant.</EmptyState>
      </div>
    );
  }
  const { stats, payments, orders, webhooks } = dashboard;
  const verifiedPaid = payments.filter((p) => p.status === 'paid' && p.chainVerified === true).length;

  return (
    <div className="page-wrap pt-6 sm:pt-8">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="lime"><Store className="h-3.5 w-3.5" /> Merchant workspace</Pill>
            <Pill tone="ok"><span className="h-1.5 w-1.5 rounded-full bg-ok" /> Stellar Testnet</Pill>
            <Pill>Demo merchant</Pill>
          </div>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">Payments & settlement</h1>
          <p className="mt-2 max-w-2xl text-[1.02rem] font-medium leading-relaxed text-muted">
            Every order below is backed by a real Soroban transaction. Paid status is recorded only after COLXPND verifies the adapter event and the USDC transfer on-chain — and each transaction is re-checked live from Stellar RPC when this page loads.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/merchant" className="btn-secondary btn-sm"><RefreshCw className="h-4 w-4" /> Refresh & re-verify</a>
          <Link href="/store" className="btn-primary btn-sm"><Store className="h-4 w-4" /> Open demo store</Link>
        </div>
      </div>

      <Card className="mt-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-center gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-ink text-lg font-extrabold text-lime dark:bg-lime dark:text-ink">NS</span>
          <div className="min-w-0">
            <div className="break-words text-xl font-extrabold">{dashboard.merchant.name}</div>
            <div className="mt-0.5 text-sm font-semibold text-muted">Settlement wallet</div>
            <div className="break-all font-mono text-xs font-semibold text-ink-soft">{dashboard.merchant.walletAddress}</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full border border-line bg-surface2 px-3 py-1.5 font-mono text-xs font-semibold text-muted">{dashboard.merchant.walletAddress.slice(0, 8)}…{dashboard.merchant.walletAddress.slice(-6)}</span>
          <a
            href={`https://stellar.expert/explorer/testnet/account/${dashboard.merchant.walletAddress}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface2 px-3 py-1.5 text-xs font-bold text-ink-soft transition hover:border-ink/25"
          >
            Explorer <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </Card>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="label">Total received</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-lime/35 text-ink dark:bg-lime/20 dark:text-lime"><CircleDollarSign className="h-4 w-4" /></span>
          </div>
          <div className="stat-value mt-5">{stats.totalReceived} <span className="text-lg font-bold text-muted">USDC</span></div>
          <div className="mt-2 text-sm font-semibold text-muted">≈ {formatUsd(Number(stats.totalReceived))} settled to merchant wallet</div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="label">Successful payments</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ok/15 text-ok"><CheckCircle2 className="h-4 w-4" /></span>
          </div>
          <div className="stat-value mt-5">{stats.successful}</div>
          <div className="mt-2 text-sm font-semibold text-muted">{verifiedPaid} live-verified on Stellar RPC</div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="label">Pending payments</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-warn/15 text-warn"><Clock className="h-4 w-4" /></span>
          </div>
          <div className="stat-value mt-5">{stats.pending}</div>
          <div className="mt-2 text-sm font-semibold text-muted">Awaiting customer wallet or confirmation</div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="label">Failed payments</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-danger/15 text-danger"><XCircle className="h-4 w-4" /></span>
          </div>
          <div className="stat-value mt-5">{stats.failed}</div>
          <div className="mt-2 text-sm font-semibold text-muted">{stats.expired} expired · never marked paid</div>
        </Card>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <h2 className="text-xl font-extrabold">Payments</h2>
                <p className="text-sm font-medium text-muted">Amounts, customers, order references and live on-chain verification.</p>
              </div>
              <Pill>{payments.length} intents</Pill>
            </div>
            {payments.length === 0 ? (
              <div className="p-5 sm:p-6">
                <EmptyState
                  icon={<ReceiptText className="h-5 w-5" />}
                  title="No payments yet"
                  action={<Link href="/store" className="btn-primary btn-sm">Open demo store <ArrowRight className="h-4 w-4" /></Link>}
                >
                  Complete a checkout at Northstar Supply Co. with Pay with COLXPND or USDC to see a verified settlement appear here.
                </EmptyState>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1080px] text-left">
                  <thead>
                    <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-muted">
                      <th className="px-6 py-3">Order reference</th>
                      <th className="px-4 py-3">Customer wallet</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">On-chain verification</th>
                      <th className="px-4 py-3">Hosted pay link</th>
                      <th className="px-6 py-3 text-right">Transaction</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id} className="table-row-hover border-b border-line/60 last:border-0 align-top">
                        <td className="px-6 py-4">
                          <div className="font-extrabold">{p.orderId}</div>
                          <div className="mt-0.5 text-xs font-semibold text-muted">
                            {new Date(p.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </div>
                          {p.failureReason && <div className="mt-1 max-w-[220px] text-xs font-semibold text-danger">{p.failureReason}</div>}
                        </td>
                        <td className="px-4 py-4">
                          {p.customerWallet ? (
                            <span className="font-mono text-xs font-semibold text-ink-soft" title={p.customerWallet}>{shortAddress(p.customerWallet, 5)}</span>
                          ) : (
                            <span className="text-xs font-semibold text-muted">Not connected yet</span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-right font-extrabold tnum">{p.amount} <span className="text-xs font-bold text-muted">USDC</span></td>
                        <td className="px-4 py-4"><StatusBadge status={p.status} /></td>
                        <td className="px-4 py-4">
                          {p.chainVerified === true && (
                            <Pill tone="ok"><ShieldCheck className="h-3.5 w-3.5" /> Verified · ledger {p.chainLedger}</Pill>
                          )}
                          {p.chainVerified === false && (
                            <Pill tone="danger">Chain mismatch ({p.chainStatus})</Pill>
                          )}
                          {p.chainVerified === null && p.txHash && (
                            <Pill tone="warn">Chain {p.chainStatus ?? 'checking'}</Pill>
                          )}
                          {!p.txHash && p.status === 'paid' && <Pill tone="ok">Verified at settlement</Pill>}
                          {!p.txHash && p.status !== 'paid' && <span className="text-xs font-semibold text-muted">—</span>}
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex flex-col items-start gap-1.5">
                            <Link
                              href={`/pay/${encodeURIComponent(p.id)}`}
                              className="inline-flex items-center gap-1 font-mono text-xs font-bold text-ink-soft underline decoration-line underline-offset-4 hover:text-ink"
                            >
                              /pay/{p.id.slice(0, 10)}… <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                            <CopyButton value={p.checkoutUrl} label="Copy URL" />
                          </div>
                        </td>
                        <td className="px-6 py-4 text-right">
                          {p.txHash ? (
                            <a href={p.explorerUrl!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-ink-soft underline decoration-line underline-offset-4 transition hover:text-ink hover:decoration-brand">
                              {shortAddress(p.txHash, 6)} <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          ) : (
                            <span className="text-xs font-semibold text-muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {orders.length > 0 && (
            <Card className="overflow-hidden">
              <div className="border-b border-line px-5 py-4 sm:px-6">
                <h2 className="text-xl font-extrabold">Store orders</h2>
                <p className="text-sm font-medium text-muted">Orders created by the Northstar Supply Co. demo checkout.</p>
              </div>
              <div className="divide-y divide-line">
                {orders.slice(0, 8).map((order) => {
                  const items = Array.isArray(order.items) ? (order.items as Array<{ name?: string; quantity?: number }>) : [];
                  return (
                    <div key={order.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/store/order/${encodeURIComponent(order.orderRef)}`} className="font-extrabold hover:underline">{order.orderRef}</Link>
                          <StatusBadge status={order.status} />
                        </div>
                        <div className="mt-1 text-sm font-medium text-muted">
                          {items.map((i) => `${i.quantity ?? 1}× ${i.name ?? 'Item'}`).join(' · ') || 'Store order'}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-4">
                        <span className="font-extrabold tnum">{order.amount} USDC</span>
                        <Link href={`/store/order/${encodeURIComponent(order.orderRef)}`} className="inline-flex items-center gap-1 text-sm font-bold text-ink-soft hover:text-ink">
                          Receipt <ArrowUpRight className="h-4 w-4" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <div>
                <div className="label">Webhooks</div>
                <h2 className="mt-1 text-xl font-extrabold">Signed event delivery</h2>
              </div>
              <Webhook className="h-5 w-5 text-brand dark:text-lime" />
            </div>
            <p className="mt-2 text-sm font-medium leading-relaxed text-muted">
              COLXPND signs each payment event with HMAC-SHA256 and a timestamp. The demo receiver verifies the signature and rejects stale deliveries before accepting them.
            </p>
            <div className="mt-4 space-y-2">
              {webhooks.endpoints.length === 0 && <div className="surface-note">No webhook endpoints configured. Create one via <code className="font-mono text-xs">POST /api/v1/webhooks</code>.</div>}
              {webhooks.endpoints.map((ep) => (
                <div key={ep.id} className="rounded-2xl border border-line bg-surface2 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs font-bold text-ink-soft">{ep.description || ep.url}</span>
                    <Pill tone={ep.active ? 'ok' : 'neutral'}>{ep.active ? 'Active' : 'Paused'}</Pill>
                  </div>
                  <div className="mt-1 break-all font-mono text-[11px] leading-snug text-muted">{ep.url}</div>
                  <div className="mt-1 text-[11px] font-semibold text-muted">Secret {ep.secretPreview}</div>
                </div>
              ))}
            </div>

            <div className="mt-5">
              <div className="label mb-2">Recent deliveries</div>
              {webhooks.deliveries.length === 0 ? (
                <div className="surface-note">No webhook deliveries yet. A signed event is sent when a payment is verified as paid.</div>
              ) : (
                <div className="space-y-2">
                  {webhooks.deliveries.map((delivery) => {
                    const payload = safePayload(delivery.payload);
                    return (
                      <div key={delivery.id} className="rounded-2xl border border-line bg-surface2 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold">{delivery.eventType}</span>
                          <StatusBadge status={delivery.status} />
                        </div>
                        <div className="mt-1 text-xs font-semibold text-muted">
                          {payload.data?.orderId ?? '—'} · {payload.data?.amount ?? '—'} USDC · attempts {delivery.attempts}
                          {delivery.lastStatusCode ? ` · HTTP ${delivery.lastStatusCode}` : ''}
                        </div>
                        {delivery.lastError && <div className="mt-1 text-[11px] font-semibold text-danger">{delivery.lastError}</div>}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2 font-extrabold"><Activity className="h-4 w-4 text-brand dark:text-lime" /> Merchant API</div>
            <p className="mt-2 text-sm font-medium leading-relaxed text-muted">
              External merchants create payment intents with their API key, keep it server-side, and use the checkout widget or SDK to collect payment. Order references are unique per merchant and idempotency keys protect payment creation.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <Link href="/developer" className="btn-primary btn-sm w-full">
                Open the developer console <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/developers" className="btn-secondary btn-sm w-full">
                Read the developer docs <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </Card>

          <div className="surface-note leading-relaxed">
            <span className="font-extrabold text-ink">Settlement note.</span> Dashboard totals are computed from COLXPND payment records that were verified against Stellar at settlement. A live RPC check on this page confirms each transaction is still successful in its ledger. Card balances are never shown as fabricated chain data.
          </div>
        </div>
      </div>
    </div>
  );
}
