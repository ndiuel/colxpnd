'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Minus, Plus, ShoppingBag } from 'lucide-react';
import { useCart } from './cart-provider';

export function AddToCartButton({ productId, compact = false }: { productId: string; compact?: boolean }) {
  const { addItem } = useCart();
  const [added, setAdded] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        addItem(productId, 1);
        setAdded(true);
        setTimeout(() => setAdded(false), 1500);
      }}
      className={compact ? 'btn-primary btn-sm w-full' : 'btn-primary w-full'}
    >
      {added ? <Check className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
      {added ? 'Added to cart' : 'Add to cart'}
    </button>
  );
}

export function AddToCartPanel({ productId }: { productId: string }) {
  const { addItem } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="inline-flex items-center rounded-full border border-line bg-surface">
          <button
            type="button"
            aria-label="Decrease quantity"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink transition hover:bg-surface2"
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="w-8 text-center text-lg font-extrabold tnum">{quantity}</span>
          <button
            type="button"
            aria-label="Increase quantity"
            onClick={() => setQuantity((q) => Math.min(10, q + 1))}
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink transition hover:bg-surface2"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            addItem(productId, quantity);
            setAdded(true);
            setTimeout(() => setAdded(false), 1800);
          }}
          className="btn-primary flex-1 py-3.5 text-lg"
        >
          {added ? <Check className="h-5 w-5" /> : <ShoppingBag className="h-5 w-5" />}
          {added ? `Added ${quantity} to cart` : 'Add to cart'}
        </button>
      </div>
      {added && (
        <Link href="/store/cart" className="btn-secondary w-full">
          View cart & checkout
        </Link>
      )}
    </div>
  );
}
