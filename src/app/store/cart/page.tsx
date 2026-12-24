'use client';

import Link from 'next/link';
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useCart } from '@/components/store/cart-provider';
import { ProductArt } from '@/components/store/product-art';
import { Card, EmptyState } from '@/components/ui';
import { formatUsd } from '@/lib/amount';

export default function CartPage() {
  const { detailed, subtotal, setQuantity, removeItem, count } = useCart();

  if (detailed.length === 0) {
    return (
      <div className="page-wrap pt-8 sm:pt-10">
        <h1 className="text-4xl font-extrabold tracking-tight">Your cart</h1>
        <div className="mt-6">
          <EmptyState
            icon={<ShoppingBag className="h-5 w-5" />}
            title="Your cart is empty"
            action={<Link href="/store" className="btn-primary">Browse the collection <ArrowRight className="h-4 w-4" /></Link>}
          >
            Add something considered from Northstar Supply Co., then try Pay with COLXPND at checkout.
          </EmptyState>
        </div>
      </div>
    );
  }

  return (
    <div className="page-wrap pt-8 sm:pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="label">Northstar Supply Co.</div>
          <h1 className="mt-1 text-4xl font-extrabold tracking-tight">Your cart</h1>
        </div>
        <Link href="/store" className="text-sm font-bold underline decoration-line underline-offset-4 hover:decoration-brand">Continue shopping</Link>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.4fr_0.6fr] lg:items-start">
        <Card className="divide-y divide-line overflow-hidden">
          {detailed.map((item) => (
            <div key={item.productId} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
              <Link href={`/store/product/${item.productId}`} className="block w-full shrink-0 overflow-hidden rounded-2xl sm:w-32">
                <ProductArt product={item.product} className="aspect-[16/10] sm:aspect-square" />
              </Link>
              <div className="min-w-0 flex-1">
                <Link href={`/store/product/${item.productId}`} className="text-xl font-extrabold leading-tight hover:text-brand dark:hover:text-lime">
                  {item.product.name}
                </Link>
                <div className="mt-0.5 text-sm font-semibold text-muted">{item.product.tagline}</div>
                <div className="mt-1 text-sm font-bold tnum">{formatUsd(Number(item.product.priceUsd))} each</div>
              </div>
              <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                <div className="inline-flex items-center rounded-full border border-line bg-surface">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity(item.productId, item.quantity - 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-surface2"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-7 text-center font-extrabold tnum">{item.quantity}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity(item.productId, Math.min(10, item.quantity + 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-surface2"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-lg font-extrabold tnum">{formatUsd(item.lineTotal)}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${item.product.name}`}
                    onClick={() => removeItem(item.productId)}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </Card>

        <Card className="p-5 sm:p-6 lg:sticky lg:top-24">
          <div className="label">Order summary</div>
          <h2 className="mt-1 text-2xl font-extrabold">Summary</h2>
          <dl className="mt-4 space-y-3 text-[0.98rem]">
            <div className="flex justify-between">
              <dt className="font-semibold text-muted">Items ({count})</dt>
              <dd className="font-extrabold tnum">{formatUsd(subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="font-semibold text-muted">Demo shipping</dt>
              <dd className="font-extrabold text-ok">Free</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-3 text-lg">
              <dt className="font-extrabold">Total due</dt>
              <dd className="font-extrabold tnum">{formatUsd(subtotal)} <span className="text-sm font-bold text-muted">USDC</span></dd>
            </div>
          </dl>
          <Link href="/store/checkout" className="btn-primary mt-5 w-full py-3.5 text-lg">
            Checkout <ArrowRight className="h-5 w-5" />
          </Link>
          <p className="mt-3 text-center text-xs font-semibold text-muted">
            Choose Pay with COLXPND or pay with wallet USDC at checkout.
          </p>
        </Card>
      </div>
    </div>
  );
}
