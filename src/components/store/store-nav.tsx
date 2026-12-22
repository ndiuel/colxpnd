'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft, ShoppingBag, Store } from 'lucide-react';
import { useCart } from './cart-provider';

export function StoreNav() {
  const pathname = usePathname();
  const { count } = useCart();
  return (
    <div className="border-b border-line bg-surface/70">
      <div className="page-wrap flex h-14 items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ink text-paper dark:bg-lime/15 dark:text-lime">
            <Store className="h-4 w-4" />
          </span>
          <div className="leading-tight">
            <div className="text-sm font-extrabold tracking-tight">Northstar Supply Co.</div>
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">Demo merchant</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/store"
            className={`rounded-full px-3 py-1.5 text-sm font-bold transition ${pathname === '/store' ? 'bg-ink text-paper dark:bg-lime dark:text-on-accent' : 'text-ink-soft hover:bg-ink/5'}`}
          >
            Shop
          </Link>
          <Link
            href="/store/cart"
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold transition ${
              pathname === '/store/cart' ? 'bg-ink text-paper dark:bg-lime dark:text-on-accent' : 'text-ink-soft hover:bg-ink/5'
            }`}
          >
            <ShoppingBag className="h-4 w-4" /> Cart
            {count > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-lime px-1.5 text-xs font-extrabold text-on-accent">{count}</span>
            )}
          </Link>
          <Link href="/" className="hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-ink-soft transition hover:bg-ink/5 sm:inline-flex">
            <ArrowLeft className="h-4 w-4" /> COLXPND
          </Link>
        </div>
      </div>
    </div>
  );
}
