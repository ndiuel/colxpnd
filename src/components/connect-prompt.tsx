'use client';

import { Wallet } from 'lucide-react';
import { useWallet } from './wallet-provider';
import { Card, Spinner } from './ui';

export function ConnectPrompt({
  title = 'Connect your wallet to continue',
  description = 'COLXPND is non-custodial. Your wallet signs every transaction — we never ask for a seed phrase or private key.',
}: {
  title?: string;
  description?: string;
}) {
  const { connect, connecting } = useWallet();
  return (
    <div className="page-wrap pt-12 sm:pt-16">
      <Card className="mx-auto max-w-xl p-8 text-center sm:p-10">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-lime text-on-accent">
          <Wallet className="h-6 w-6" />
        </div>
        <h1 className="mt-5 text-3xl font-extrabold">{title}</h1>
        <p className="mx-auto mt-3 max-w-md text-[1.02rem] font-medium leading-relaxed text-muted">{description}</p>
        <button type="button" onClick={() => void connect()} disabled={connecting} className="btn-primary mx-auto mt-6 px-6 py-3.5 text-lg">
          {connecting ? <Spinner className="h-5 w-5" /> : <Wallet className="h-5 w-5" />}
          {connecting ? 'Connecting…' : 'Connect wallet'}
        </button>
        <p className="mt-4 text-xs font-semibold text-muted">Compatible with Freighter, xBull, Albedo, Hana and other Stellar wallets on testnet.</p>
      </Card>
    </div>
  );
}
