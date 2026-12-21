'use client';

import { useState } from 'react';
import { Check, Coins, Droplets, ShieldCheck } from 'lucide-react';
import { useWallet } from './wallet-provider';
import { Alert, Spinner } from './ui';
import { getErrorMessage } from '@/lib/sdk-client';

export function OnboardingActions({
  wallet,
  funded,
  usdcTrustline,
  onDone,
  tone = 'full',
}: {
  wallet: string;
  funded: boolean;
  usdcTrustline: boolean;
  onDone: () => void | Promise<void>;
  tone?: 'full' | 'compact';
}) {
  const { signTransaction } = useWallet();
  const [busy, setBusy] = useState<'fund' | 'trustline' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fund = async () => {
    setBusy('fund');
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/testnet/fund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wallet }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? 'Could not fund wallet.');
      setMessage('Testnet XLM sent. Refreshing your position…');
      await onDone();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const addTrustline = async () => {
    setBusy('trustline');
    setError(null);
    setMessage(null);
    try {
      const prep = await fetch('/api/wallet/trustline/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wallet }),
      });
      const prepJson = await prep.json();
      if (!prep.ok) throw new Error(prepJson?.error?.message ?? 'Could not prepare trustline.');
      if (!prepJson.alreadyHasTrustline) {
        const signed = await signTransaction(prepJson.xdr, prepJson.networkPassphrase);
        const submit = await fetch('/api/wallet/trustline', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ signedXdr: signed }),
        });
        const submitJson = await submit.json();
        if (!submit.ok) throw new Error(submitJson?.error?.message ?? 'Could not submit trustline.');
      }
      setMessage('USDC trustline enabled. You can now receive and repay testnet USDC.');
      await onDone();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const steps = [
    {
      key: 'fund' as const,
      done: funded,
      title: 'Activate testnet wallet',
      body: 'Get free testnet XLM from Friendbot to pay network fees and post collateral.',
      action: (
        <button type="button" onClick={fund} disabled={busy !== null || funded} className="btn-primary btn-sm">
          {busy === 'fund' ? <Spinner /> : funded ? <Check className="h-4 w-4" /> : <Droplets className="h-4 w-4" />}
          {funded ? 'Funded' : busy === 'fund' ? 'Funding…' : 'Fund with Friendbot'}
        </button>
      ),
    },
    {
      key: 'trustline' as const,
      done: usdcTrustline,
      title: 'Enable USDC in your wallet',
      body: 'A one-time USDC trustline lets your wallet receive borrowed USDC and make repayments.',
      action: (
        <button
          type="button"
          onClick={addTrustline}
          disabled={busy !== null || !funded || usdcTrustline}
          className="btn-primary btn-sm"
        >
          {busy === 'trustline' ? <Spinner /> : usdcTrustline ? <Check className="h-4 w-4" /> : <Coins className="h-4 w-4" />}
          {usdcTrustline ? 'Trustline active' : busy === 'trustline' ? 'Confirm in wallet…' : 'Enable USDC'}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      {tone === 'full' && (
        <div className="flex items-center gap-2 text-sm font-bold text-ink-soft">
          <ShieldCheck className="h-4 w-4 text-brand dark:text-lime" />
          One-time setup for Stellar testnet — takes about 20 seconds.
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {steps.map((step) => (
          <div
            key={step.key}
            className={`rounded-2xl border p-4 ${step.done ? 'border-ok/25 bg-ok/5' : 'border-line bg-surface2'}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-base font-extrabold">
                  {step.done && <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ok/15"><Check className="h-3.5 w-3.5 text-ok" /></span>}
                  {step.title}
                </div>
                <p className="mt-1 text-sm font-medium leading-snug text-muted">{step.body}</p>
              </div>
            </div>
            <div className="mt-3">{step.action}</div>
          </div>
        ))}
      </div>
      {message && <Alert tone="success">{message}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  );
}
