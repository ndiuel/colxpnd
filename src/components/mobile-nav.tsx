'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowDownToLine,
  Banknote,
  Building2,
  Code2,
  LayoutDashboard,
  Menu,
  SquareTerminal,
  Store,
  X,
} from 'lucide-react';
import { LogoMark } from './logo';
import { ThemeToggle } from './theme-toggle';

type NavItem = {
  href: string;
  label: string;
  icon: React.ReactNode;
  match: (pathname: string) => boolean;
};

const APP_NAV: NavItem[] = [
  { href: '/', label: 'Dashboard', icon: <LayoutDashboard className="h-5 w-5" />, match: (p) => p === '/' },
  { href: '/borrow', label: 'Borrow', icon: <Banknote className="h-5 w-5" />, match: (p) => p.startsWith('/borrow') },
  { href: '/repay', label: 'Repay', icon: <ArrowDownToLine className="h-5 w-5" />, match: (p) => p.startsWith('/repay') },
  { href: '/store', label: 'Store', icon: <Store className="h-5 w-5" />, match: (p) => p.startsWith('/store') },
];

const BUSINESS_NAV: NavItem[] = [
  { href: '/merchant', label: 'Merchant', icon: <Building2 className="h-5 w-5" />, match: (p) => p.startsWith('/merchant') },
  { href: '/developers', label: 'Developers', icon: <Code2 className="h-5 w-5" />, match: (p) => p.startsWith('/developers') },
  { href: '/developer', label: 'Console', icon: <SquareTerminal className="h-5 w-5" />, match: (p) => p === '/developer' || p.startsWith('/developer/') },
];

const BOTTOM_NAV: NavItem[] = [
  { href: '/', label: 'Home', icon: <LayoutDashboard className="h-5 w-5" />, match: (p) => p === '/' },
  { href: '/borrow', label: 'Borrow', icon: <Banknote className="h-5 w-5" />, match: (p) => p.startsWith('/borrow') },
  { href: '/repay', label: 'Repay', icon: <ArrowDownToLine className="h-5 w-5" />, match: (p) => p.startsWith('/repay') },
  { href: '/store', label: 'Store', icon: <Store className="h-5 w-5" />, match: (p) => p.startsWith('/store') },
];

const MobileNavContext = createContext<{ open: boolean; openMenu: () => void; closeMenu: () => void } | null>(null);

function useMobileNav() {
  const ctx = useContext(MobileNavContext);
  if (!ctx) throw new Error('useMobileNav must be used inside MobileNavProvider');
  return ctx;
}

export function MobileNavProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const [open, setOpen] = useState(false);
  const hideBottomNav = pathname.startsWith('/store/checkout') || pathname.startsWith('/pay/');

  const openMenu = useCallback(() => setOpen(true), []);
  const closeMenu = useCallback(() => setOpen(false), []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <MobileNavContext.Provider value={{ open, openMenu, closeMenu }}>
      <div className={`flex min-h-screen flex-col ${hideBottomNav ? '' : 'pb-bottom-nav lg:pb-0'}`}>
        {children}
      </div>
      <MobileDrawer />
      {!hideBottomNav && <MobileBottomNav />}
    </MobileNavContext.Provider>
  );
}

export function MobileMenuButton() {
  const { open, openMenu } = useMobileNav();
  return (
    <button
      type="button"
      aria-label="Open menu"
      aria-expanded={open}
      aria-controls="mobile-menu"
      onClick={openMenu}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-soft transition hover:border-ink/25 lg:hidden"
    >
      <Menu className="h-[18px] w-[18px]" />
    </button>
  );
}

function DrawerLink({ item, pathname, onNavigate }: { item: NavItem; pathname: string; onNavigate: () => void }) {
  const active = item.match(pathname);
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={`flex items-center gap-3 rounded-2xl px-3 py-3 text-base font-bold transition ${
        active ? 'bg-lime/15 text-ink' : 'text-ink-soft hover:bg-surface2 hover:text-ink'
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
          active
            ? 'border-lime/40 bg-lime/20 text-brand dark:text-lime'
            : 'border-line bg-surface2 text-muted'
        }`}
      >
        {item.icon}
      </span>
      {item.label}
    </Link>
  );
}

function MobileDrawer() {
  const pathname = usePathname() || '/';
  const { open, closeMenu } = useMobileNav();
  const panelRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 40);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeMenu();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open, closeMenu]);

  if (!open) return null;

  return (
    <div className="lg:hidden">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close menu"
        onClick={closeMenu}
        className="drawer-backdrop fixed inset-0 z-[55] cursor-default bg-black/55 backdrop-blur-sm"
      />
      <aside
        ref={panelRef}
        id="mobile-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Site menu"
        className="drawer-panel fixed inset-y-0 right-0 z-[60] flex w-[min(20rem,86vw)] flex-col border-l border-line bg-surface shadow-lift"
      >
        <div className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-line px-5">
          <Link href="/" onClick={closeMenu} className="inline-flex items-center gap-2.5" aria-label="COLXPND home">
            <LogoMark className="h-8 w-8" />
            <span className="text-[1.05rem] font-extrabold tracking-[0.06em] text-ink">COLXPND</span>
          </Link>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={closeMenu}
            aria-label="Close menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface2 text-ink transition hover:border-ink/25"
          >
            <X className="h-[18px] w-[18px]" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-5">
          <div className="label mb-2 px-2">App</div>
          <nav className="space-y-1" aria-label="App navigation">
            {APP_NAV.map((item) => (
              <DrawerLink key={item.href} item={item} pathname={pathname} onNavigate={closeMenu} />
            ))}
          </nav>

          <div className="label mb-2 mt-7 px-2">Business</div>
          <nav className="space-y-1" aria-label="Business navigation">
            {BUSINESS_NAV.map((item) => (
              <DrawerLink key={item.href} item={item} pathname={pathname} onNavigate={closeMenu} />
            ))}
          </nav>

          <div className="label mb-2 mt-7 px-2">Preferences</div>
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface2 px-4 py-3">
            <div>
              <div className="text-sm font-extrabold text-ink">Appearance</div>
              <div className="text-xs font-semibold text-muted">Switch light or dark theme</div>
            </div>
            <ThemeToggle />
          </div>
        </div>

        <div className="shrink-0 border-t border-line px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between text-xs font-bold text-muted">
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-ok" /> Stellar Testnet
            </span>
            <span>Non-custodial</span>
          </div>
        </div>
      </aside>
    </div>
  );
}

function MobileBottomNav() {
  const pathname = usePathname() || '/';
  const { open, openMenu } = useMobileNav();
  const moreActive = BUSINESS_NAV.some((item) => item.match(pathname));

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line/80 bg-paper/90 backdrop-blur-xl lg:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 gap-0.5 px-2 pt-1.5 pb-[calc(0.3rem+env(safe-area-inset-bottom))]">
        {BOTTOM_NAV.map((item) => {
          const active = item.match(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className="flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5"
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                  active ? 'bg-lime/25 text-brand dark:text-lime' : 'text-muted'
                }`}
              >
                {item.icon}
              </span>
              <span className={`text-[10.5px] font-bold leading-none ${active ? 'text-ink' : 'text-muted'}`}>
                {item.label}
              </span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={openMenu}
          aria-haspopup="dialog"
          aria-expanded={open}
          className="flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5"
        >
          <span
            className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
              moreActive || open ? 'bg-lime/25 text-brand dark:text-lime' : 'text-muted'
            }`}
          >
            <Menu className="h-5 w-5" />
          </span>
          <span className={`text-[10.5px] font-bold leading-none ${moreActive || open ? 'text-ink' : 'text-muted'}`}>
            More
          </span>
        </button>
      </div>
    </nav>
  );
}
