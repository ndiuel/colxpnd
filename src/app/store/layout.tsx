import { CartProvider } from '@/components/store/cart-provider';
import { StoreNav } from '@/components/store/store-nav';

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider>
      <StoreNav />
      {children}
    </CartProvider>
  );
}
