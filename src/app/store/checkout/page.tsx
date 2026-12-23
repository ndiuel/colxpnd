'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Braces,
  CircleDollarSign,
  CheckCircle2,
  ExternalLink,
  LockKeyhole,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Store,
  Zap,
} from 'lucide-react';
import { useCart } from '@/components/store/cart-provider';
import { Card, EmptyState, Spinner } from '@/components/ui';
import { ColxpndCheckout, type CheckoutApiTraceEvent } from '@/components/colxpnd-checkout';
import { CopyButton } from '@/components/copy-button';
import { getErrorMessage } from '@/lib/sdk-client';
import { formatUsd } from '@/lib/amount';
import type { PaymentIntent } from '@colxpnd/sdk';

const SESSION_KEY = 'colxpnd-store-checkout-v1';

interface CheckoutSession {
  order: {
    id: string;
    orderRef: string;
    total: string;
    totalRaw: string;
    currency: string;
    items: Array<{ productId: string; name: string; quantity: number; unitPriceUsd: string; lineTotal: string }>;
  };
  paymentId: string;
  method: 'colxpnd' | 'usdc';
  checkoutUrl?: string;
  customerName?: string;
  customerEmail?: string;
}

interface TraceEntry extends CheckoutApiTraceEvent {
  id: number;
  at: string;
}

export default function CheckoutPage() {
  const router = useRouter();
  const { detailed, subtotal, count, clear } = useCart();
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [method, setMethod] = useState<'colxpnd' | 'usdc'>('colxpnd');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [session, setSession] = useState<CheckoutSession | null>(null);
  const [paid, setPaid] = useState(false);
  const [apiEvents, setApiEvents] = useState<TraceEntry[]>([]);
  const traceId = useRef(0);
  const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydrated = useRef(false);

  const addTrace = useCallback((event: CheckoutApiTraceEvent) => {
    setApiEvents((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.method === event.method && last.path === event.path && last.detail === event.detail && last.ok === event.ok) {
        return prev;
      }
      traceId.current += 1;
      const next: TraceEntry = {
        ...event,
        id: traceId.current,
        at: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      };
      return [...prev, next].slice(-10);
    });
  }, []);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CheckoutSession;
        if (parsed?.paymentId && parsed?.order) {
          setSession(parsed);
          setMethod(parsed.method);
        }
      }
    } catch {
      // ignore
    }
    hydrated.current = true;
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
    };
  }, []);

  const persistSession = (next: CheckoutSession | null) => {
    setSession(next);
    try {
      if (next) sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
      else sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  };

  const startCheckout = async () => {
    if (detailed.length === 0) return;
    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch('/api/store/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: detailed.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          customerName: customerName.trim() || undefined,
          customerEmail: customerEmail.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? 'Could not create your order.');
      const next: CheckoutSession = {
        order: json.order,
        paymentId: json.payment.id,
        method,
        checkoutUrl: json.payment.checkoutUrl ?? `${window.location.origin}/pay/${json.payment.id}`,
        customerName: customerName.trim() || undefined,
        customerEmail: customerEmail.trim() || undefined,
      };
      persistSession(next);
      addTrace({
        method: 'POST',
        path: '/api/v1/payments',
        label: 'Create payment intent (server-side SDK)',
        ok: true,
        detail: `201 Created · ${json.payment.id} · checkoutUrl ${next.checkoutUrl}`,
      });
    } catch (err) {
      setCreateError(getErrorMessage(err));
      addTrace({
        method: 'POST',
        path: '/api/v1/payments',
        label: 'Create payment intent (server-side SDK)',
        ok: false,
        detail: getErrorMessage(err),
      });
    } finally {
      setCreating(false);
    }
  };

  const handlePaid = useCallback(
    (payment: PaymentIntent, tx?: { transaction: { explorerUrl: string } }) => {
      if (!session) return;
      setPaid(true);
      clear();
      try {
        sessionStorage.removeItem(SESSION_KEY);
      } catch {
        // ignore
      }
      const target = `/store/order/${encodeURIComponent(session.order.orderRef)}`;
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
      redirectTimer.current = setTimeout(() => router.push(target), 2200);
    },
    [session, clear, router],
  );

  const cancelSession = () => {
    persistSession(null);
    setPaid(false);
  };

  if (!session && hydrated.current && detailed.length === 0) {
    return (
      <div className="page-wrap pt-8 sm:pt-10">
        <h1 className="text-4xl font-extrabold tracking-tight">Checkout</h1>
        <div className="mt-6">
          <EmptyState
            icon={<ShoppingBag className="h-5 w-5" />}
            title="Nothing to check out yet"
            action={<Link href="/store" className="btn-primary">Browse the collection <ArrowRight className="h-4 w-4" /></Link>}
          >
            Your cart is empty. Add a product from Northstar Supply Co. to try Pay with COLXPND.
          </EmptyState>
        </div>
      </div>
    );
  }

  const sessionItems = session?.order.items ?? [];
  const displayItems = session
    ? sessionItems.map((i) => ({ ...i, product: detailed.find((d) => d.productId === i.productId)?.product }))
    : detailed.map((d) => ({
        productId: d.productId,
        name: d.product.name,
        quantity: d.quantity,
        unitPriceUsd: d.product.priceUsd,
        lineTotal: formatUsd(d.lineTotal),
        product: d.product,
      }));
  const displayTotal = session ? Number(session.order.total) : subtotal;

  return (
    <div className="page-wrap pt-8 sm:pt-10">
      <Link href="/store/cart" className="inline-flex items-center gap-1.5 text-sm font-bold text-muted transition hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Back to cart
      </Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="label">Northstar Supply Co.</div>
          <h1 className="mt-1 text-4xl font-extrabold tracking-tight">Checkout</h1>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-xs font-bold text-muted">
          <LockKeyhole className="h-4 w-4 text-ok" /> Non-custodial · You sign in your wallet
        </div>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_0.9fr] lg:items-start">
        <div className="space-y-5">
          {session ? (
            paid ? (
              <Card className="p-6 text-center sm:p-8">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-ok/15">
                  <CheckCircle2 className="h-8 w-8 text-ok" />
                </div>
                <h2 className="mt-4 text-3xl font-extrabold">Order paid on-chain</h2>
                <p className="mx-auto mt-2 max-w-md font-medium leading-relaxed text-muted">
                  Northstar Supply Co. has received {session.order.total} USDC for order {session.order.orderRef}. Your cart has been cleared and the order is recorded as paid.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Link href={`/store/order/${encodeURIComponent(session.order.orderRef)}`} className="btn-primary">
                    View order receipt <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link href="/store" className="btn-secondary">Keep shopping</Link>
                </div>
                <p className="mt-3 text-xs font-semibold text-muted">Redirecting to your receipt…</p>
              </Card>
            ) : (
              <ColxpndCheckout
                paymentId={session.paymentId}
                method={method}
                onPaid={handlePaid}
                onCancel={cancelSession}
                onTrace={addTrace}
              />
            )
          ) : (
            <>
              <Card className="p-5 sm:p-6">
                <div className="label">Payment method</div>
                <h2 className="mt-1 text-2xl font-extrabold">How would you like to pay?</h2>
                <div className="mt-4 grid gap-3">
                  <button
                    type="button"
                    onClick={() => setMethod('colxpnd')}
                    className={`flex items-start gap-4 rounded-2xl border p-4 text-left transition ${
                      method === 'colxpnd' ? 'border-ink bg-lime/20 shadow-soft dark:border-lime' : 'border-line bg-surface2 hover:border-ink/25'
                    }`}
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-lime dark:bg-lime dark:text-ink">
                      <Zap className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 text-lg font-extrabold">
                        Pay with COLXPND
                        <span className="rounded-full bg-ink px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-lime dark:bg-lime dark:text-ink">Recommended</span>
                        {method === 'colxpnd' && <CheckCircle2 className="h-4 w-4 text-ok" />}
                      </span>
                      <span className="mt-1 block text-sm font-medium leading-relaxed text-muted">
                        Borrow USDC against eligible collateral on Blend and pay the merchant in one atomic transaction. Your collateral stays invested.
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod('usdc')}
                    className={`flex items-start gap-4 rounded-2xl border p-4 text-left transition ${
                      method === 'usdc' ? 'border-ink bg-lime/20 shadow-soft dark:border-lime' : 'border-line bg-surface2 hover:border-ink/25'
                    }`}
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#2775CA] text-white">
                      <CircleDollarSign className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-lg font-extrabold">
                        Pay with USDC
                        {method === 'usdc' && <CheckCircle2 className="h-4 w-4 text-ok" />}
                      </span>
                      <span className="mt-1 block text-sm font-medium leading-relaxed text-muted">
                        Send USDC directly from your wallet balance to the merchant. No borrowing or collateral required.
                      </span>
                    </span>
                  </button>
                </div>
              </Card>

              <Card className="p-5 sm:p-6">
                <div className="label">Contact (optional)</div>
                <h2 className="mt-1 text-xl font-extrabold">Who is this order for?</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="checkout-name" className="label mb-2 block">Name</label>
                    <input id="checkout-name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="input text-base" placeholder="Alex Rivera" autoComplete="name" />
                  </div>
                  <div>
                    <label htmlFor="checkout-email" className="label mb-2 block">Email</label>
                    <input id="checkout-email" type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} className="input text-base" placeholder="alex@example.com" autoComplete="email" />
                  </div>
                </div>
                <p className="mt-2 text-xs font-semibold text-muted">Stored only as order metadata on the demo merchant. This is a testnet store — no goods are shipped.</p>

                {createError && (
                  <div className="mt-4 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm font-semibold text-danger">{createError}</div>
                )}

                <button type="button" onClick={() => void startCheckout()} disabled={creating || detailed.length === 0} className="btn-primary mt-5 w-full py-4 text-lg">
                  {creating ? <Spinner className="h-5 w-5" /> : <LockKeyhole className="h-5 w-5" />}
                  {creating ? 'Creating secure payment session…' : method === 'colxpnd' ? 'Continue to Pay with COLXPND' : 'Continue to USDC payment'}
                </button>
                <div className="mt-3 flex items-start gap-2 text-xs font-medium leading-relaxed text-muted">
                  {method === 'colxpnd' ? (
                    <>
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>Borrowing creates a liability that accrues interest. If your health factor falls below 1.00, Blend may liquidate your collateral. You will review the quote and sign in your wallet before anything happens.</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>You will pay with testnet USDC from your own wallet. Make sure your wallet holds the Blend testnet USDC asset.</span>
                    </>
                  )}
                </div>
              </Card>
            </>
          )}
        </div>

        <div className="space-y-5 lg:sticky lg:top-24">
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="label">Order summary</div>
              <h2 className="mt-1 text-xl font-extrabold">{session ? `Order ${session.order.orderRef}` : 'Your order'}</h2>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-surface2 text-ink"><Store className="h-5 w-5" /></span>
          </div>
          <div className="mt-4 space-y-3">
            {displayItems.map((item) => (
              <div key={item.productId} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[0.95rem] font-extrabold leading-tight">{item.name}</div>
                  <div className="text-xs font-semibold text-muted">Qty {item.quantity} · {formatUsd(Number(item.unitPriceUsd))} each</div>
                </div>
                <div className="shrink-0 font-bold tnum">{item.lineTotal}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-2 border-t border-line pt-4 text-[0.95rem]">
            <div className="flex justify-between">
              <span className="font-semibold text-muted">Items ({session ? sessionItems.reduce((s, i) => s + i.quantity, 0) : count})</span>
              <span className="font-bold tnum">{formatUsd(displayTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-semibold text-muted">Demo shipping</span>
              <span className="font-bold text-ok">Free</span>
            </div>
            <div className="flex items-baseline justify-between border-t border-line pt-3 text-lg">
              <span className="font-extrabold">Total due</span>
              <span className="font-extrabold tnum">{formatUsd(displayTotal)} <span className="text-sm font-bold text-muted">USDC</span></span>
            </div>
          </div>
          {!session && (
            <div className="mt-4 rounded-2xl bg-surface2 p-3 text-xs font-semibold leading-relaxed text-muted">
              Payment is created server-side and bound to this merchant, amount, order reference and a 15-minute expiry. The order is marked paid only after on-chain verification.
            </div>
          )}
          {session && !paid && (
            <div className="mt-4 rounded-2xl border border-line bg-surface2 p-3 text-xs font-semibold leading-relaxed text-muted">
              Paying with <span className="font-extrabold text-ink">{method === 'colxpnd' ? 'COLXPND' : 'USDC'}</span>. Complete the payment panel to settle order {session.order.orderRef}.
            </div>
          )}
          {session?.checkoutUrl && (
            <div className="mt-3 rounded-2xl border border-line bg-surface2 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wide text-muted">Hosted pay link</span>
                <CopyButton value={session.checkoutUrl} label="Copy link" />
              </div>
              <Link
                href={`/pay/${encodeURIComponent(session.paymentId)}`}
                className="mt-1.5 inline-flex items-center gap-1.5 break-all font-mono text-[11px] font-semibold text-ink-soft underline decoration-line underline-offset-4 hover:text-ink"
              >
                /pay/{session.paymentId} <ExternalLink className="h-3 w-3 shrink-0" />
              </Link>
            </div>
          )}
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="label">Live API usage</div>
              <h2 className="mt-1 text-xl font-extrabold">Powered by the COLXPND API</h2>
            </div>
            <Braces className="h-5 w-5 text-brand dark:text-lime" />
          </div>
          <p className="mt-2 text-sm font-medium leading-relaxed text-muted">
            The demo store is a real merchant integration. Its server creates intents with <code className="font-mono text-xs">@colxpnd/sdk</code> and a server-side API key; your browser only uses the public payment intent id.
          </p>
          <div className="mt-4 space-y-2">
            {apiEvents.length === 0 && (
              <div className="rounded-2xl border border-dashed border-line bg-surface2 p-3 text-xs font-semibold text-muted">
                Start checkout to watch live API calls: create intent, prepare unsigned transaction, submit signed XDR, verify on-chain events.
              </div>
            )}
            {apiEvents.map((event) => (
              <div key={event.id} className="rounded-2xl border border-line bg-surface2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-mono text-[11px] font-extrabold text-ink">
                    <span className="rounded bg-ink px-1.5 py-0.5 text-[10px] text-lime dark:bg-lime dark:text-ink">{event.method}</span>
                    <span className="break-all">{event.path}</span>
                  </span>
                  <span className={`text-[10px] font-extrabold uppercase tracking-wide ${event.ok ? 'text-ok' : 'text-danger'}`}>
                    {event.ok ? 'OK' : 'Error'}
                  </span>
                </div>
                <div className="mt-1 text-xs font-bold text-ink-soft">{event.label}</div>
                {event.detail && <div className="mt-0.5 break-words text-[11px] font-medium leading-snug text-muted">{event.detail}</div>}
                <div className="mt-1 text-[10px] font-semibold text-muted">{event.at}</div>
              </div>
            ))}
          </div>
          {session && (
            <div className="mt-4 rounded-2xl border border-line bg-surface2 p-3 text-xs font-semibold leading-relaxed text-muted">
              <span className="font-extrabold text-ink">Server-side request:</span> <code className="font-mono text-[11px]">POST /api/v1/payments</code> with <code className="font-mono text-[11px]">Authorization: Bearer ••••••</code> and <code className="font-mono text-[11px]">Idempotency-Key: store-order-{session.order.orderRef}</code>. Response includes <code className="font-mono text-[11px]">checkoutUrl</code>.
            </div>
          )}
        </Card>
        </div>
      </div>
    </div>
  );
}
