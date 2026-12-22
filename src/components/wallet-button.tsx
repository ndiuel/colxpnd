'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, ExternalLink, LogOut, Wallet } from 'lucide-react';
import { useWallet } from './wallet-provider';
import { Spinner } from './ui';
import { shortAddress } from '@/lib/amount';

export function WalletButton() {
  const { address, connecting, ready, error, connect, disconnect, clearError } = useWallet();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const copy = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard may be unavailable in insecure contexts
    }
  };

  if (!address) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            clearError();
            void connect();
          }}
          disabled={connecting || !ready}
          className="btn-primary btn-sm shrink-0 whitespace-nowrap px-3 sm:px-4"
        >
          {connecting ? <Spinner /> : <Wallet className="h-4 w-4 shrink-0" />}
          <span className="sm:hidden">{connecting ? 'Connecting…' : 'Connect'}</span>
          <span className="hidden sm:inline">{connecting ? 'Connecting…' : 'Connect wallet'}</span>
        </button>
        {error && (
          <div className="absolute -right-11 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-danger/30 bg-surface p-3 text-sm font-semibold text-ink shadow-lift md:right-0">
            <div className="text-danger">Wallet connection failed</div>
            <div className="mt-1 font-medium text-ink-soft">{error}</div>
            <button type="button" className="mt-2 text-xs font-bold uppercase tracking-wide text-muted hover:text-ink" onClick={clearError}>
              Dismiss
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative" ref={popRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1.5 pl-2 pr-3 text-sm font-bold text-ink shadow-soft transition hover:border-ink/25"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ok/15">
          <span className="h-2 w-2 rounded-full bg-ok" />
        </span>
        <span className="tnum">{shortAddress(address, 4)}</span>
        <ChevronDown className="h-4 w-4 text-muted" />
      </button>
      {open && (
        <div className="absolute -right-11 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-3xl border border-line bg-surface p-4 shadow-lift md:right-0">
          <div className="label">Connected wallet</div>
          <div className="mt-2 break-all rounded-2xl bg-surface2 p-3 font-mono text-xs leading-relaxed text-ink-soft">
            {address}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={copy} className="btn-secondary btn-sm">
              {copied ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <a
              href={`https://stellar.expert/explorer/testnet/account/${address}`}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary btn-sm"
            >
              <ExternalLink className="h-4 w-4" /> Explorer
            </a>
          </div>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void disconnect();
            }}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-danger transition hover:bg-danger/10"
          >
            <LogOut className="h-4 w-4" /> Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
