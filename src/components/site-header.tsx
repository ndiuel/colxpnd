'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from './logo';
import { ThemeToggle } from './theme-toggle';
import { WalletButton } from './wallet-button';

const NAV = [
  { href: '/', label: 'Dashboard', match: (p: string) => p === '/' },
  { href: '/borrow', label: 'Borrow', match: (p: string) => p.startsWith('/borrow') },
  { href: '/repay', label: 'Repay', match: (p: string) => p.startsWith('/repay') },
  { href: '/store', label: 'Store', match: (p: string) => p.startsWith('/store') },
  { href: '/merchant', label: 'Merchant', match: (p: string) => p.startsWith('/merchant') },
  { href: '/developers', label: 'Developers', match: (p: string) => p.startsWith('/developers') },
];

export function SiteHeader() {
  const pathname = usePathname() || '/';
  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/85 backdrop-blur-xl">
      <div className="page-wrap flex h-16 items-center justify-between gap-2 sm:gap-3">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-full px-3.5 py-2 text-[0.95rem] font-bold transition ${
                  active
                    ? 'bg-ink text-paper dark:bg-lime dark:text-ink'
                    : 'text-ink-soft hover:bg-ink/5 hover:text-ink dark:hover:bg-white/5'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          <WalletButton />
        </div>
      </div>
      <div className="border-t border-line/60 md:hidden">
        <nav className="page-wrap scrollbar-none flex gap-0.5 overflow-x-auto py-2 sm:gap-1">
          {NAV.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-bold transition sm:px-3 sm:text-sm ${
                  active ? 'bg-ink text-paper dark:bg-lime dark:text-ink' : 'text-ink-soft'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
