'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from './logo';
import { ThemeToggle } from './theme-toggle';
import { WalletButton } from './wallet-button';
import { MobileMenuButton } from './mobile-nav';

const NAV = [
  { href: '/', label: 'Dashboard', match: (p: string) => p === '/' },
  { href: '/borrow', label: 'Borrow', match: (p: string) => p.startsWith('/borrow') },
  { href: '/repay', label: 'Repay', match: (p: string) => p.startsWith('/repay') },
  { href: '/store', label: 'Store', match: (p: string) => p.startsWith('/store') },
  { href: '/merchant', label: 'Merchant', match: (p: string) => p.startsWith('/merchant') },
  { href: '/developers', label: 'Developers', match: (p: string) => p.startsWith('/developers') },
  { href: '/developer', label: 'Console', match: (p: string) => p === '/developer' || p.startsWith('/developer/') },
];

export function SiteHeader() {
  const pathname = usePathname() || '/';
  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/85 backdrop-blur-xl">
      <div className="page-wrap flex h-16 items-center justify-between gap-2 sm:gap-3">
        <Logo />
        <nav className="hidden items-center gap-0.5 lg:flex xl:gap-1" aria-label="Main navigation">
          {NAV.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`whitespace-nowrap rounded-full px-2.5 py-2 text-[0.9rem] font-bold transition xl:px-3.5 xl:text-[0.95rem] ${
                  active
                    ? 'bg-ink text-paper dark:bg-lime dark:text-on-accent'
                    : 'text-ink-soft hover:bg-ink/5 hover:text-ink dark:hover:bg-white/[0.06]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div className="hidden lg:block">
            <ThemeToggle />
          </div>
          <WalletButton />
          <MobileMenuButton />
        </div>
      </div>
    </header>
  );
}
