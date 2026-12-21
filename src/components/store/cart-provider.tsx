'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getProduct, STORE_PRODUCTS, type StoreProduct } from '@/lib/store/catalog';

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface DetailedCartItem extends CartItem {
  product: StoreProduct;
  lineTotal: number;
}

interface CartContextValue {
  items: CartItem[];
  detailed: DetailedCartItem[];
  count: number;
  subtotal: number;
  addItem: (productId: string, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);
const STORAGE_KEY = 'colxpnd-store-cart-v1';

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const clean = parsed
            .filter((i) => i && typeof i.productId === 'string' && STORE_PRODUCTS.some((p) => p.id === i.productId))
            .map((i) => ({ productId: i.productId, quantity: Math.max(1, Math.min(10, Number(i.quantity) || 1)) }));
          setItems(clean);
        }
      }
    } catch {
      // ignore corrupted storage
    }
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // storage may be unavailable
    }
  }, [items]);

  const addItem = useCallback((productId: string, quantity = 1) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.productId === productId);
      if (existing) {
        return prev.map((i) =>
          i.productId === productId ? { ...i, quantity: Math.min(10, i.quantity + quantity) } : i,
        );
      }
      return [...prev, { productId, quantity: Math.min(10, Math.max(1, quantity)) }];
    });
  }, []);

  const setQuantity = useCallback((productId: string, quantity: number) => {
    setItems((prev) =>
      quantity <= 0
        ? prev.filter((i) => i.productId !== productId)
        : prev.map((i) => (i.productId === productId ? { ...i, quantity: Math.min(10, quantity) } : i)),
    );
  }, []);

  const removeItem = useCallback((productId: string) => {
    setItems((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<CartContextValue>(() => {
    const detailed: DetailedCartItem[] = items
      .map((item) => {
        const product = getProduct(item.productId);
        if (!product) return null;
        return { ...item, product, lineTotal: Number(product.priceUsd) * item.quantity };
      })
      .filter((x): x is DetailedCartItem => Boolean(x));
    return {
      items,
      detailed,
      count: items.reduce((sum, i) => sum + i.quantity, 0),
      subtotal: detailed.reduce((sum, i) => sum + i.lineTotal, 0),
      addItem,
      setQuantity,
      removeItem,
      clear,
    };
  }, [items, addItem, setQuantity, removeItem, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
