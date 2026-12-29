'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Droplets,
  ExternalLink,
  KeyRound,
  Link2,
  LogOut,
  Play,
  RefreshCw,
  RotateCw,
  Send,
  ShieldCheck,
  SquareTerminal,
  Trash2,
  Wallet,
  Webhook,
} from 'lucide-react';
import { useWallet } from '@/components/wallet-provider';
import { CopyButton } from '@/components/copy-button';
import { Alert, Card, EmptyState, Pill, Spinner, StatusBadge } from '@/components/ui';
import { getErrorMessage } from '@/lib/sdk-client';

interface MerchantView {
  id: string;
  name: string;
  walletAddress: string;
  status: string;
  onChainRegistered: boolean;
  onChainRegisteredAt: number | null;
  registrationTxHash: string | null;
  apiKey: {
    prefix: string;
    status: string;
    createdAt: number | null;
    lastUsedAt: number | null;
    revokedAt: number | null;
  };
  createdAt: number;
  updatedAt: number;
}

interface KeyEvent {
  id: string;
  merchantId: string;
  event: string;
  keyPrefix: string;
  actorWallet: string | null;
  createdAt: number;
}

interface NetworkInfo {
  network: string;
  isTestnet: boolean;
  explorerBaseUrl: string;
  adapterAddress: string;
}

interface SessionView {
  authenticated: boolean;
  walletAddress?: string;
  expiresAt?: number;
  merchant?: MerchantView | null;
  keyEvents?: KeyEvent[];
  network?: NetworkInfo;
}

interface Challenge {
  challengeId: string;
  walletAddress: string;
  message: string;
  expiresAt: number;
  networkPassphrase: string;
}

interface PaymentItem {
  id: string;
  status: string;
  amount: string;
  currency: string;
  orderId: string;
  description: string | null;
  customerWallet: string | null;
  txHash: string | null;
  paidAt: string | null;
  expiresAt: string;
  createdAt: string;
  checkoutUrl: string;
  explorerUrl?: string | null;
}

interface WebhookEndpointItem {
  id: string;
  url: string;
  description: string | null;
  active: boolean;
  secretPreview: string;
  createdAt: number;
}

interface WebhookDeliveryItem {
  id: string;
  endpointId: string;
  eventId: string;
  eventType: string;
  payload: string;
  status: string;
  attempts: number;
  lastStatusCode: number | null;
  lastError: string | null;
  createdAt: number;
  deliveredAt: number | null;
}

interface WebhookData {
  endpoints: WebhookEndpointItem[];
  deliveries: WebhookDeliveryItem[];
}

interface Reveal {
  label: string;
  value: string;
  copyLabel: string;
  hint: string;
}

async function api<T>(path: string, options?: { method?: string; body?: unknown }): Promise<T> {
  const hasBody = options?.body !== undefined;
  const res = await fetch(path, {
    method: options?.method ?? 'GET',
    credentials: 'same-origin',
    headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
    body: hasBody ? JSON.stringify(options?.body) : undefined,
    cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const issues = json?.error?.details?.issues as Array<{ message?: string }> | undefined;
    const issueText = Array.isArray(issues)
      ? issues.map((issue) => issue.message).filter(Boolean).join(' ')
      : '';
    throw new Error(issueText || json?.error?.message || `Request failed with status ${res.status}.`);
  }
  return json as T;
}

function formatWhen(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function short(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

function fieldLabel(text: string, htmlFor: string) {
  return (
    <label htmlFor={htmlFor} className="label mb-1.5 block">
      {text}
    </label>
  );
}

function SecretReveal({ reveal, onDismiss }: { reveal: Reveal; onDismiss: () => void }) {
  return (
    <Alert tone="success" title={`${reveal.label} — shown once`} className="mt-4">
      <div className="mt-2 rounded-2xl border border-line bg-surface p-3">
        <div className="break-all font-mono text-xs font-semibold leading-relaxed text-ink">
          {reveal.value}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <CopyButton value={reveal.value} label={reveal.copyLabel} />
          <button type="button" onClick={onDismiss} className="btn-secondary btn-sm">
            <Check className="h-4 w-4" /> I have stored it
          </button>
        </div>
      </div>
      <div className="mt-2 text-xs font-semibold leading-relaxed text-muted">{reveal.hint}</div>
    </Alert>
  );
}

export function DeveloperConsole() {
  const { address, connecting, error: walletError, connect, disconnect, signMessage, signTransaction } = useWallet();

  const [session, setSession] = useState<SessionView | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);

  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [merchantName, setMerchantName] = useState('');
  const [merchantBusy, setMerchantBusy] = useState(false);
  const [merchantError, setMerchantError] = useState<string | null>(null);

  const [revealed, setRevealed] = useState<Reveal | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [regBusy, setRegBusy] = useState<'prepare' | 'sign' | 'submit' | null>(null);
  const [fundBusy, setFundBusy] = useState(false);

  const [keyBusy, setKeyBusy] = useState<'rotate' | 'revoke' | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookData | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [amount, setAmount] = useState('25.00');
  const [orderId, setOrderId] = useState(() => `PLAY-${Date.now().toString(36).toUpperCase().slice(-6)}`);
  const [description, setDescription] = useState('Developer console test payment');
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [lastPayment, setLastPayment] = useState<PaymentItem | null>(null);

  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookDesc, setWebhookDesc] = useState('');
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const [webhookActionId, setWebhookActionId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api<SessionView>('/api/developer/session')
      .then((view) => {
        if (alive) setSession(view);
      })
      .catch(() => {
        if (alive) setSession({ authenticated: false });
      })
      .finally(() => {
        if (alive) setSessionLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const isAuthed = Boolean(session?.authenticated && session.walletAddress);
  const merchant = isAuthed ? session?.merchant ?? null : null;
  const network = session?.network;
  const merchantId = merchant?.id ?? null;
  const walletMatches = Boolean(isAuthed && address && session?.walletAddress === address);
  const webhookEndpointUrl = useMemo(() => {
    const map = new Map<string, string>();
    for (const endpoint of webhooks?.endpoints ?? []) map.set(endpoint.id, endpoint.url);
    return map;
  }, [webhooks]);

  const refreshPayments = useCallback(async () => {
    const res = await api<{ payments: PaymentItem[] }>('/api/developer/payments');
    setPayments(res.payments);
  }, []);

  const refreshWebhooks = useCallback(async () => {
    const res = await api<WebhookData>('/api/developer/webhooks');
    setWebhooks(res);
  }, []);

  useEffect(() => {
    if (!merchantId) {
      setPayments([]);
      setWebhooks(null);
      return;
    }
    let alive = true;
    setDataLoading(true);
    setDataError(null);
    Promise.all([
      api<{ payments: PaymentItem[] }>('/api/developer/payments'),
      api<WebhookData>('/api/developer/webhooks'),
    ])
      .then(([paymentsRes, webhooksRes]) => {
        if (!alive) return;
        setPayments(paymentsRes.payments);
        setWebhooks(webhooksRes);
      })
      .catch((err) => {
        if (alive) setDataError(getErrorMessage(err));
      })
      .finally(() => {
        if (alive) setDataLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [merchantId]);

  const refreshAll = async () => {
    if (!merchantId) return;
    setDataLoading(true);
    setDataError(null);
    try {
      await Promise.all([refreshPayments(), refreshWebhooks()]);
    } catch (err) {
      setDataError(getErrorMessage(err));
    } finally {
      setDataLoading(false);
    }
  };

  const applyMerchant = (updated: MerchantView, keyEvents?: KeyEvent[]) => {
    setSession((current) =>
      current
        ? { ...current, merchant: updated, keyEvents: keyEvents ?? current.keyEvents ?? [] }
        : current,
    );
  };

  const clearMessages = () => {
    setActionError(null);
    setNotice(null);
  };

  const signIn = async () => {
    if (!address) {
      await connect();
      return;
    }
    clearMessages();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const { challenge } = await api<{ challenge: Challenge }>('/api/developer/auth/challenge', {
        method: 'POST',
        body: { wallet: address },
      });
      const signature = await signMessage(challenge.message, challenge.networkPassphrase);
      const view = await api<SessionView>('/api/developer/auth/verify', {
        method: 'POST',
        body: { challengeId: challenge.challengeId, wallet: address, signature },
      });
      setSession(view);
      setRevealed(null);
      setConfirmRevoke(false);
      setLastPayment(null);
    } catch (err) {
      setAuthError(getErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const signOut = async () => {
    clearMessages();
    setAuthError(null);
    try {
      await api('/api/developer/auth/logout', { method: 'POST' });
    } catch {
      // Clear local state even if the network call fails.
    }
    setSession((current) => ({ authenticated: false, network: current?.network }));
    setRevealed(null);
    setConfirmRevoke(false);
    setPayments([]);
    setWebhooks(null);
    setLastPayment(null);
  };

  const createMerchantAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearMessages();
    setMerchantError(null);
    if (merchantName.trim().length < 2) {
      setMerchantError('Enter a merchant name of at least 2 characters.');
      return;
    }
    setMerchantBusy(true);
    try {
      const res = await api<{ merchant: MerchantView; apiKey: string; keyEvents: KeyEvent[] }>(
        '/api/developer/merchant',
        { method: 'POST', body: { name: merchantName.trim() } },
      );
      applyMerchant(res.merchant, res.keyEvents);
      setRevealed({
        label: 'Merchant API key',
        value: res.apiKey,
        copyLabel: 'Copy API key',
        hint: 'Send this key from your server as Authorization: Bearer <key>. COLXPND stores only its HMAC hash and cannot recover it later. Next, register your wallet on-chain to activate payments.',
      });
      setMerchantName('');
    } catch (err) {
      setMerchantError(getErrorMessage(err));
    } finally {
      setMerchantBusy(false);
    }
  };

  const fundWallet = async () => {
    clearMessages();
    setFundBusy(true);
    try {
      const res = await api<{ funded?: boolean; message?: string }>('/api/testnet/fund', {
        method: 'POST',
        body: { wallet: session?.walletAddress },
      });
      setNotice(
        res.funded
          ? 'Testnet XLM sent from Friendbot. You can register your merchant on-chain now.'
          : res.message || 'Friendbot request completed. Try registering on-chain now.',
      );
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setFundBusy(false);
    }
  };

  const registerOnChain = async () => {
    clearMessages();
    if (!address || !walletMatches) {
      setActionError('Connect and sign in with your merchant wallet before registering on-chain.');
      return;
    }
    setRegBusy('prepare');
    try {
      const prepared = await api<{
        xdr: string;
        networkPassphrase: string;
        hash: string;
        adapterAddress: string;
      }>('/api/developer/merchant/register/prepare', { method: 'POST' });
      setRegBusy('sign');
      const signedXdr = await signTransaction(prepared.xdr, prepared.networkPassphrase);
      setRegBusy('submit');
      const res = await api<{
        merchant: MerchantView;
        keyEvents?: KeyEvent[];
        transaction: { hash: string; explorerUrl?: string };
      }>('/api/developer/merchant/register/submit', {
        method: 'POST',
        body: { signedXdr },
      });
      applyMerchant(res.merchant, res.keyEvents);
      setNotice(
        `Merchant registered on-chain. Transaction ${short(res.transaction.hash, 10, 6)} is verified on Stellar.`,
      );
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setRegBusy(null);
    }
  };

  const rotateKey = async () => {
    clearMessages();
    setKeyBusy('rotate');
    try {
      const res = await api<{ merchant: MerchantView; apiKey: string; keyEvents: KeyEvent[] }>(
        '/api/developer/api-key/rotate',
        { method: 'POST' },
      );
      applyMerchant(res.merchant, res.keyEvents);
      setRevealed({
        label: 'New merchant API key',
        value: res.apiKey,
        copyLabel: 'Copy API key',
        hint: 'Your previous API key has been invalidated immediately. Update your server environment before making API calls.',
      });
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setKeyBusy(null);
    }
  };

  const revokeKey = async () => {
    clearMessages();
    setKeyBusy('revoke');
    try {
      const res = await api<{ merchant: MerchantView; keyEvents: KeyEvent[] }>(
        '/api/developer/api-key/revoke',
        { method: 'POST' },
      );
      applyMerchant(res.merchant, res.keyEvents);
      setConfirmRevoke(false);
      setRevealed(null);
      setNotice('API key revoked. Merchant API calls with the old key will now fail with 401.');
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setKeyBusy(null);
    }
  };

  const createPayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearMessages();
    setPayError(null);
    if (!merchant?.onChainRegistered) {
      setPayError('Complete on-chain merchant registration before creating a payment.');
      return;
    }
    setPayBusy(true);
    try {
      const res = await api<{ payment: PaymentItem }>('/api/developer/payments', {
        method: 'POST',
        body: {
          amount: amount.trim(),
          currency: 'USDC',
          orderId: orderId.trim(),
          description: description.trim() || undefined,
        },
      });
      setLastPayment(res.payment);
      setPayments((current) => [res.payment, ...current]);
      setOrderId(`PLAY-${Date.now().toString(36).toUpperCase().slice(-6)}`);
      setNotice(`Payment intent ${res.payment.id} created. Open the hosted checkout to test it.`);
    } catch (err) {
      setPayError(getErrorMessage(err));
    } finally {
      setPayBusy(false);
    }
  };

  const createWebhook = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearMessages();
    setWebhookError(null);
    setWebhookBusy(true);
    try {
      const res = await api<{ endpoint: WebhookEndpointItem; secret: string }>('/api/developer/webhooks', {
        method: 'POST',
        body: { url: webhookUrl.trim(), description: webhookDesc.trim() || undefined },
      });
      setRevealed({
        label: 'Webhook signing secret',
        value: res.secret,
        copyLabel: 'Copy secret',
        hint: 'Verify incoming deliveries with this secret: HMAC-SHA256 over "<timestamp>.<raw body>". It is only shown once.',
      });
      setWebhookUrl('');
      setWebhookDesc('');
      await refreshWebhooks();
    } catch (err) {
      setWebhookError(getErrorMessage(err));
    } finally {
      setWebhookBusy(false);
    }
  };

  const sendTestWebhook = async (endpointId?: string) => {
    clearMessages();
    setWebhookActionId(endpointId ?? 'all');
    try {
      const res = await api<{ deliveries: WebhookDeliveryItem[] }>('/api/developer/webhooks/test', {
        method: 'POST',
        body: endpointId ? { endpointId } : {},
      });
      await refreshWebhooks();
      const ok = res.deliveries.filter((delivery) => delivery.status === 'delivered').length;
      setNotice(
        `Sent ${res.deliveries.length} test webhook ${res.deliveries.length === 1 ? 'event' : 'events'} (${ok} delivered).`,
      );
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setWebhookActionId(null);
    }
  };

  const deleteWebhook = async (endpointId: string) => {
    clearMessages();
    setWebhookActionId(endpointId);
    try {
      await api(`/api/developer/webhooks/${encodeURIComponent(endpointId)}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      await refreshWebhooks();
      setNotice('Webhook endpoint deleted.');
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setWebhookActionId(null);
    }
  };

  const retryDelivery = async (deliveryId: string) => {
    clearMessages();
    setWebhookActionId(deliveryId);
    try {
      const res = await api<{ delivery: WebhookDeliveryItem }>(
        `/api/developer/webhooks/deliveries/${encodeURIComponent(deliveryId)}/retry`,
        { method: 'POST' },
      );
      await refreshWebhooks();
      setNotice(
        res.delivery.status === 'delivered'
          ? 'Webhook delivery retried and delivered.'
          : `Webhook retry finished with status ${res.delivery.status}.`,
      );
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setWebhookActionId(null);
    }
  };

  if (sessionLoading) {
    return (
      <div className="page-wrap pt-6 sm:pt-8">
        <Card className="flex items-center justify-center gap-2 p-8 text-sm font-bold text-muted">
          <Spinner /> Loading developer session…
        </Card>
      </div>
    );
  }

  if (!isAuthed) {
    return (
      <div className="page-wrap pt-6 sm:pt-8">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="lime">
              <SquareTerminal className="h-3.5 w-3.5" /> Developer console
            </Pill>
            <Pill tone="ok">
              <span className="h-1.5 w-1.5 rounded-full bg-ok" />{' '}
              {network?.isTestnet === false ? 'Stellar Mainnet' : 'Stellar Testnet'}
            </Pill>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">Merchant developer console</h1>
          <p className="max-w-2xl text-base font-medium leading-relaxed text-muted sm:text-[1.02rem]">
            Sign in with your merchant wallet, create a merchant account, register it on-chain, issue API keys
            and test payments and webhooks — no admin approval required.
          </p>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
          <Card className="min-w-0 p-4 sm:p-6">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime/35 text-ink dark:bg-lime/20 dark:text-lime">
                <Wallet className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-xl font-extrabold">Sign in with your wallet</h2>
                <p className="text-sm font-medium text-muted">No password. One signed message.</p>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              {address ? (
                <div className="rounded-2xl border border-line bg-surface2 p-3">
                  <div className="label">Connected wallet</div>
                  <div className="mt-1 break-all font-mono text-xs font-semibold text-ink-soft">{address}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void signIn()}
                      disabled={authBusy || connecting}
                      className="btn-primary btn-sm"
                    >
                      {authBusy ? <Spinner /> : <KeyRound className="h-4 w-4" />}
                      {authBusy ? 'Confirm in wallet…' : 'Sign in & continue'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void disconnect()}
                      disabled={authBusy}
                      className="btn-secondary btn-sm"
                    >
                      Use another wallet
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void connect()}
                  disabled={connecting}
                  className="btn-primary w-full sm:w-auto"
                >
                  {connecting ? <Spinner /> : <Wallet className="h-4 w-4" />}
                  {connecting ? 'Connecting…' : 'Connect wallet'}
                </button>
              )}

              {walletError && <Alert tone="danger">{walletError}</Alert>}
              {authError && <Alert tone="danger">{authError}</Alert>}

              <div className="surface-note leading-relaxed">
                Your wallet signs a one-time COLXPND challenge (SEP-53 style, with native Albedo message
                signing). COLXPND verifies the signature and issues an HttpOnly session cookie; it never
                sees or stores your secret key. Albedo, Freighter, xBull and Lobstr support sign-in.
              </div>
            </div>
          </Card>

          <Card className="min-w-0 p-4 sm:p-6">
            <div className="label">How onboarding works</div>
            <h2 className="mt-1 text-xl font-extrabold">Three steps to live test payments</h2>
            <div className="mt-4 space-y-2.5">
              {[
                {
                  n: '1',
                  title: 'Sign the challenge',
                  body: 'Proves you control the settlement wallet that will receive USDC.',
                },
                {
                  n: '2',
                  title: 'Create your merchant + API key',
                  body: 'The API key is revealed once and stored only as an HMAC hash.',
                },
                {
                  n: '3',
                  title: 'Register on-chain from your wallet',
                  body: 'Your wallet authorizes register_merchant on the COLXPND adapter. Admin keeps pause and revoke controls.',
                },
              ].map((step) => (
                <div key={step.n} className="flex items-start gap-3 rounded-2xl border border-line bg-surface2 p-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-extrabold text-paper dark:bg-lime dark:text-ink">
                    {step.n}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold">{step.title}</div>
                    <div className="mt-0.5 text-sm font-medium leading-snug text-muted">{step.body}</div>
                  </div>
                </div>
              ))}
            </div>
            <Link href="/developers" className="btn-secondary btn-sm mt-4 w-full sm:w-auto">
              Read the developer docs <ArrowRight className="h-4 w-4" />
            </Link>
          </Card>
        </div>
      </div>
    );
  }

  const busy = authBusy || merchantBusy || regBusy !== null || keyBusy !== null;

  return (
    <div className="page-wrap pt-6 sm:pt-8">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="lime">
              <SquareTerminal className="h-3.5 w-3.5" /> Developer console
            </Pill>
            <Pill tone="ok">
              <span className="h-1.5 w-1.5 rounded-full bg-ok" />{' '}
              {network?.isTestnet === false ? 'Stellar Mainnet' : 'Stellar Testnet'}
            </Pill>
            {merchant?.onChainRegistered ? (
              <Pill tone="ok">
                <ShieldCheck className="h-3.5 w-3.5" /> On-chain registered
              </Pill>
            ) : (
              <Pill tone="warn">
                <Clock className="h-3.5 w-3.5" /> Setup in progress
              </Pill>
            )}
          </div>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-5xl">Build on COLXPND</h1>
          <p className="mt-2 max-w-2xl text-base font-medium leading-relaxed text-muted sm:text-[1.02rem]">
            Self-serve merchant onboarding, API key lifecycle, hosted checkout playground and signed webhook
            testing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {merchantId && (
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={dataLoading}
              className="btn-secondary btn-sm"
            >
              {dataLoading ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
              Refresh
            </button>
          )}
          <button
            type="button"
            onClick={() => void signOut()}
            disabled={busy}
            className="btn-secondary btn-sm"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-xs font-semibold text-muted">
          <span className="inline-flex items-center gap-1.5 font-bold text-ink">
            <Wallet className="h-3.5 w-3.5" /> Signed in as
          </span>
          <span className="break-all font-mono text-[11px] text-ink-soft">{session?.walletAddress}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/developers" className="btn-secondary btn-sm">
            API docs <ExternalLink className="h-3.5 w-3.5" />
          </Link>
          <Link href="/merchant" className="btn-secondary btn-sm">
            Demo dashboard <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {revealed && <SecretReveal reveal={revealed} onDismiss={() => setRevealed(null)} />}
      {notice && (
        <Alert tone="success" className="mt-4">
          {notice}
        </Alert>
      )}
      {actionError && (
        <Alert tone="danger" className="mt-4">
          {actionError}
        </Alert>
      )}

      {!address && (
        <Alert tone="warn" className="mt-4" title="Connect your merchant wallet">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              Connect wallet <span className="break-all font-mono text-xs">{session?.walletAddress}</span> in
              this browser to sign on-chain registration transactions.
            </span>
            <button type="button" onClick={() => void connect()} disabled={connecting} className="btn-primary btn-sm">
              {connecting ? <Spinner /> : <Wallet className="h-4 w-4" />} Connect wallet
            </button>
          </div>
          {walletError && <div className="mt-2 font-semibold text-danger">{walletError}</div>}
        </Alert>
      )}

      {address && !walletMatches && (
        <Alert tone="warn" className="mt-4" title="Connected wallet does not match">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              This browser wallet <span className="break-all font-mono text-xs">{address}</span> does not match
              the signed-in wallet <span className="break-all font-mono text-xs">{session?.walletAddress}</span>.
            </span>
            <button
              type="button"
              onClick={() => void signIn()}
              disabled={authBusy}
              className="btn-primary btn-sm"
            >
              {authBusy ? <Spinner /> : <KeyRound className="h-4 w-4" />}
              {authBusy ? 'Confirm in wallet…' : 'Sign in with this wallet'}
            </button>
          </div>
          {authError && <div className="mt-2 font-semibold text-danger">{authError}</div>}
        </Alert>
      )}

      {!merchant ? (
        <Card className="mt-5 min-w-0 p-4 sm:p-6">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime/35 text-ink dark:bg-lime/20 dark:text-lime">
              <Building2 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-xl font-extrabold">Create your merchant account</h2>
              <p className="text-sm font-medium text-muted">
                Settlements go to your signed-in wallet address.
              </p>
            </div>
          </div>

          <form onSubmit={createMerchantAccount} className="mt-5 space-y-3">
            <div>
              {fieldLabel('Merchant name', 'merchant-name')}
              <input
                id="merchant-name"
                type="text"
                value={merchantName}
                onChange={(event) => setMerchantName(event.target.value)}
                maxLength={80}
                placeholder="Satellite Coffee Co."
                autoComplete="organization"
                className="input"
                disabled={merchantBusy}
              />
            </div>
            <div className="rounded-2xl border border-line bg-surface2 p-3">
              <div className="label">Settlement wallet</div>
              <div className="mt-1 break-all font-mono text-xs font-semibold text-ink-soft">
                {session?.walletAddress}
              </div>
            </div>
            {merchantError && <Alert tone="danger">{merchantError}</Alert>}
            <button type="submit" disabled={merchantBusy} className="btn-primary w-full sm:w-auto">
              {merchantBusy ? <Spinner /> : <Building2 className="h-4 w-4" />}
              {merchantBusy ? 'Creating account…' : 'Create merchant & reveal API key'}
            </button>
          </form>
        </Card>
      ) : (
        <div className="mt-5 space-y-5">
          <Card className="min-w-0 p-4 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-base font-extrabold text-lime dark:bg-lime dark:text-ink">
                  {merchant.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <h2 className="break-words text-xl font-extrabold sm:text-2xl">{merchant.name}</h2>
                  <div className="mt-0.5 text-xs font-bold uppercase tracking-wide text-muted">Settlement wallet</div>
                  <div className="mt-0.5 break-all font-mono text-xs font-semibold text-ink-soft">
                    {merchant.walletAddress}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={merchant.onChainRegistered ? 'ok' : 'warn'}>
                  {merchant.onChainRegistered ? 'On-chain registered' : 'Not registered on-chain'}
                </Pill>
                <Pill tone={merchant.apiKey.status === 'active' ? 'ok' : 'danger'}>
                  API key {merchant.apiKey.status}
                </Pill>
              </div>
            </div>

            {merchant.onChainRegistered ? (
              <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-ok/25 bg-ok/5 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 text-sm font-semibold text-ink-soft">
                  <span className="font-extrabold text-ink">Wallet registered.</span> The COLXPND adapter accepts
                  Borrow &amp; Pay for this merchant wallet.
                  {merchant.registrationTxHash && (
                    <span className="mt-1 block break-all font-mono text-[11px] text-muted">
                      tx {merchant.registrationTxHash}
                    </span>
                  )}
                </div>
                {merchant.registrationTxHash && network?.explorerBaseUrl && (
                  <a
                    href={`${network.explorerBaseUrl}/tx/${merchant.registrationTxHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary btn-sm shrink-0"
                  >
                    View on explorer <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            ) : (
              <div className="mt-4 rounded-2xl border border-warn/30 bg-warn/10 p-3.5">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
                  <div className="min-w-0">
                    <div className="font-extrabold">Register your merchant wallet on-chain</div>
                    <p className="mt-1 text-sm font-medium leading-relaxed text-ink-soft">
                      Your wallet signs a single <code className="font-mono text-xs">register_merchant</code>{' '}
                      call on the COLXPND adapter. This is required before payment intents can be created or
                      paid. COLXPND never signs for you.
                    </p>
                    {network?.adapterAddress && (
                      <div className="mt-1.5 break-all font-mono text-[11px] text-muted">
                        Adapter: {network.adapterAddress}
                      </div>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void registerOnChain()}
                        disabled={!walletMatches || regBusy !== null}
                        className="btn-primary btn-sm"
                      >
                        {regBusy ? <Spinner /> : <ShieldCheck className="h-4 w-4" />}
                        {regBusy === 'prepare'
                          ? 'Preparing…'
                          : regBusy === 'sign'
                            ? 'Confirm in wallet…'
                            : regBusy === 'submit'
                              ? 'Submitting & verifying…'
                              : 'Register on-chain'}
                      </button>
                      {network?.isTestnet !== false && (
                        <button
                          type="button"
                          onClick={() => void fundWallet()}
                          disabled={fundBusy || !walletMatches}
                          className="btn-secondary btn-sm"
                        >
                          {fundBusy ? <Spinner /> : <Droplets className="h-4 w-4" />}
                          {fundBusy ? 'Funding…' : 'Get testnet XLM'}
                        </button>
                      )}
                    </div>
                    {!walletMatches && (
                      <div className="mt-2 text-xs font-semibold text-warn">
                        Connect and sign in with your merchant wallet to continue.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="min-w-0 p-4 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="label">API keys</div>
                  <h2 className="mt-1 text-xl font-extrabold">Merchant key lifecycle</h2>
                </div>
                <KeyRound className="h-5 w-5 shrink-0 text-brand dark:text-lime" />
              </div>
              <div className="mt-4 space-y-2.5">
                <div className="flex flex-col gap-1 rounded-2xl border border-line bg-surface2 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <span className="label">Active key prefix</span>
                  <span className="break-all font-mono text-xs font-semibold text-ink">{merchant.apiKey.prefix}…</span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="rounded-2xl border border-line bg-surface2 p-3.5">
                    <div className="label">Status</div>
                    <div className="mt-1.5">
                      <Pill tone={merchant.apiKey.status === 'active' ? 'ok' : 'danger'}>
                        {merchant.apiKey.status === 'active' ? 'Active' : 'Revoked'}
                      </Pill>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-line bg-surface2 p-3.5">
                    <div className="label">Created</div>
                    <div className="mt-1 text-sm font-bold">{formatWhen(merchant.apiKey.createdAt)}</div>
                  </div>
                  <div className="rounded-2xl border border-line bg-surface2 p-3.5">
                    <div className="label">Last used</div>
                    <div className="mt-1 text-sm font-bold">
                      {merchant.apiKey.lastUsedAt ? formatWhen(merchant.apiKey.lastUsedAt) : 'Never'}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-line bg-surface2 p-3.5">
                    <div className="label">Revoked</div>
                    <div className="mt-1 text-sm font-bold">
                      {merchant.apiKey.revokedAt ? formatWhen(merchant.apiKey.revokedAt) : '—'}
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {merchant.apiKey.status === 'active' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void rotateKey()}
                      disabled={keyBusy !== null}
                      className="btn-primary btn-sm"
                    >
                      {keyBusy === 'rotate' ? <Spinner /> : <RotateCw className="h-4 w-4" />}
                      {keyBusy === 'rotate' ? 'Rotating…' : 'Rotate key'}
                    </button>
                    {confirmRevoke ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void revokeKey()}
                          disabled={keyBusy !== null}
                          className="btn-primary btn-sm bg-danger text-paper hover:bg-danger dark:bg-danger dark:text-paper"
                        >
                          {keyBusy === 'revoke' ? <Spinner /> : <Ban className="h-4 w-4" />}
                          {keyBusy === 'revoke' ? 'Revoking…' : 'Confirm revoke'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRevoke(false)}
                          disabled={keyBusy !== null}
                          className="btn-secondary btn-sm"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRevoke(true)}
                        disabled={keyBusy !== null}
                        className="btn-secondary btn-sm text-danger"
                      >
                        <Ban className="h-4 w-4" /> Revoke key
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void rotateKey()}
                    disabled={keyBusy !== null}
                    className="btn-primary btn-sm"
                  >
                    {keyBusy === 'rotate' ? <Spinner /> : <KeyRound className="h-4 w-4" />}
                    {keyBusy === 'rotate' ? 'Issuing…' : 'Issue new key'}
                  </button>
                )}
              </div>
              <div className="surface-note mt-3 leading-relaxed">
                Rotating invalidates the previous key immediately. API keys are stored as HMAC-SHA256
                (peppered with the server secret) and are never logged or recoverable.
              </div>

              <div className="mt-5">
                <div className="label mb-2">Key history</div>
                {(session?.keyEvents?.length ?? 0) === 0 ? (
                  <div className="surface-note">No key events recorded yet.</div>
                ) : (
                  <div className="space-y-2">
                    {session?.keyEvents?.map((event) => (
                      <div
                        key={event.id}
                        className="flex flex-col gap-1 rounded-2xl border border-line bg-surface2 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <Pill tone={event.event === 'revoked' ? 'danger' : 'neutral'}>{event.event}</Pill>
                          <span className="break-all font-mono text-[11px] font-semibold text-muted">
                            {event.keyPrefix}…
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-muted">
                          {formatWhen(event.createdAt)}
                          {event.actorWallet ? ` · ${short(event.actorWallet)}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            <Card className="min-w-0 p-4 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="label">Payment playground</div>
                  <h2 className="mt-1 text-xl font-extrabold">Create a test payment</h2>
                </div>
                <Coins className="h-5 w-5 shrink-0 text-brand dark:text-lime" />
              </div>
              <p className="mt-2 text-sm font-medium leading-relaxed text-muted">
                Creates a real payment intent with your session and returns a hosted checkout link. The intent
                becomes paid only after the customer&apos;s wallet transaction is verified on-chain.
              </p>

              {!merchant.onChainRegistered && (
                <Alert tone="warn" className="mt-4">
                  Complete on-chain merchant registration above to enable the playground.
                </Alert>
              )}

              <form onSubmit={createPayment} className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    {fieldLabel('Amount (USDC)', 'play-amount')}
                    <input
                      id="play-amount"
                      type="text"
                      inputMode="decimal"
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      placeholder="25.00"
                      className="input"
                      disabled={payBusy || !merchant.onChainRegistered}
                    />
                  </div>
                  <div>
                    {fieldLabel('Order reference', 'play-order')}
                    <input
                      id="play-order"
                      type="text"
                      value={orderId}
                      onChange={(event) => setOrderId(event.target.value)}
                      placeholder="PLAY-1001"
                      maxLength={64}
                      className="input font-mono text-base"
                      disabled={payBusy || !merchant.onChainRegistered}
                    />
                  </div>
                </div>
                <div>
                  {fieldLabel('Description (optional)', 'play-desc')}
                  <input
                    id="play-desc"
                    type="text"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="Developer console test payment"
                    maxLength={200}
                    className="input"
                    disabled={payBusy || !merchant.onChainRegistered}
                  />
                </div>
                {payError && <Alert tone="danger">{payError}</Alert>}
                <button
                  type="submit"
                  disabled={payBusy || !merchant.onChainRegistered}
                  className="btn-primary w-full sm:w-auto"
                >
                  {payBusy ? <Spinner /> : <Play className="h-4 w-4" />}
                  {payBusy ? 'Creating intent…' : 'Create payment intent'}
                </button>
              </form>

              {lastPayment && (
                <div className="mt-4 rounded-2xl border border-ok/30 bg-ok/5 p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-ok" />
                    <span className="font-extrabold">Payment intent created</span>
                    <StatusBadge status={lastPayment.status} />
                  </div>
                  <div className="mt-1.5 break-all text-sm font-semibold text-ink-soft">
                    {lastPayment.orderId} · {lastPayment.amount} {lastPayment.currency}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <a
                      href={`/pay/${encodeURIComponent(lastPayment.id)}`}
                      className="btn-primary btn-sm"
                    >
                      Open hosted checkout <ArrowUpRight className="h-4 w-4" />
                    </a>
                    <CopyButton value={lastPayment.checkoutUrl} label="Copy checkout link" />
                  </div>
                  <div className="mt-2 break-all font-mono text-[11px] text-muted">
                    {lastPayment.checkoutUrl}
                  </div>
                </div>
              )}
            </Card>
          </div>

          <Card className="min-w-0 overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="min-w-0">
                <h2 className="text-xl font-extrabold">Recent payment intents</h2>
                <p className="text-sm font-medium text-muted">
                  Real intents created through the console or your merchant API key.
                </p>
              </div>
              <Pill>{payments.length} intents</Pill>
            </div>
            {dataError && (
              <div className="p-4 sm:p-6">
                <Alert tone="danger">{dataError}</Alert>
              </div>
            )}
            {!dataError && payments.length === 0 ? (
              <div className="p-4 sm:p-6">
                <EmptyState icon={<Coins className="h-5 w-5" />} title="No payments yet">
                  Create a payment intent in the playground above, then open the hosted checkout to pay with a
                  testnet wallet.
                </EmptyState>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {payments.slice(0, 20).map((payment) => (
                  <div
                    key={payment.id}
                    className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-all font-extrabold">{payment.orderId}</span>
                        <StatusBadge status={payment.status} />
                      </div>
                      <div className="mt-1 text-sm font-semibold text-ink-soft">
                        {payment.amount} {payment.currency}
                        <span className="font-medium text-muted"> · {formatWhen(payment.createdAt)}</span>
                      </div>
                      {payment.description && (
                        <div className="mt-0.5 break-words text-xs font-medium text-muted">
                          {payment.description}
                        </div>
                      )}
                      {payment.txHash && payment.explorerUrl && (
                        <a
                          href={payment.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex max-w-full items-center gap-1 break-all font-mono text-[11px] font-bold text-ink-soft underline decoration-line underline-offset-4 hover:text-ink"
                        >
                          tx {short(payment.txHash, 8, 6)} <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`/pay/${encodeURIComponent(payment.id)}`}
                        className="btn-secondary btn-sm"
                      >
                        <Link2 className="h-4 w-4" /> Hosted checkout
                      </a>
                      <CopyButton value={payment.checkoutUrl} label="Copy link" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="min-w-0 p-4 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="label">Webhooks</div>
                <h2 className="mt-1 text-xl font-extrabold">Endpoints, test events &amp; deliveries</h2>
                <p className="mt-1 text-sm font-medium leading-relaxed text-muted">
                  Register HTTPS endpoints, send a signed <code className="font-mono text-xs">webhook.test</code>{' '}
                  event, and inspect or retry deliveries. Private and loopback addresses are rejected by SSRF
                  protection.
                </p>
              </div>
              <Webhook className="h-5 w-5 shrink-0 text-brand dark:text-lime" />
            </div>

            <form onSubmit={createWebhook} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  {fieldLabel('Endpoint URL', 'webhook-url')}
                  <input
                    id="webhook-url"
                    type="url"
                    value={webhookUrl}
                    onChange={(event) => setWebhookUrl(event.target.value)}
                    placeholder="https://example.com/api/colxpnd/webhook"
                    className="input font-mono text-base sm:text-sm"
                    disabled={webhookBusy}
                    required
                  />
                </div>
                <div className="sm:col-span-2 sm:max-w-md">
                  {fieldLabel('Description (optional)', 'webhook-desc')}
                  <input
                    id="webhook-desc"
                    type="text"
                    value={webhookDesc}
                    onChange={(event) => setWebhookDesc(event.target.value)}
                    placeholder="Order fulfilment webhook"
                    maxLength={200}
                    className="input"
                    disabled={webhookBusy}
                  />
                </div>
              </div>
              {webhookError && <Alert tone="danger">{webhookError}</Alert>}
              <button type="submit" disabled={webhookBusy} className="btn-primary w-full sm:w-auto">
                {webhookBusy ? <Spinner /> : <Webhook className="h-4 w-4" />}
                {webhookBusy ? 'Adding endpoint…' : 'Add webhook endpoint'}
              </button>
            </form>

            <div className="mt-6 grid gap-5 lg:grid-cols-2">
              <div className="min-w-0">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="label">Endpoints</div>
                  <span className="text-xs font-bold text-muted">{webhooks?.endpoints.length ?? 0} total</span>
                </div>
                {(webhooks?.endpoints.length ?? 0) === 0 ? (
                  <div className="surface-note">
                    No webhook endpoints yet. Add an HTTPS endpoint above to receive signed payment events.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {webhooks?.endpoints.map((endpoint) => (
                      <div key={endpoint.id} className="rounded-2xl border border-line bg-surface2 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="break-all text-sm font-extrabold">
                            {endpoint.description || 'Webhook endpoint'}
                          </span>
                          <Pill tone={endpoint.active ? 'ok' : 'neutral'}>
                            {endpoint.active ? 'Active' : 'Paused'}
                          </Pill>
                        </div>
                        <div className="mt-1 break-all font-mono text-[11px] leading-relaxed text-muted">
                          {endpoint.url}
                        </div>
                        <div className="mt-1 text-[11px] font-semibold text-muted">
                          Secret {endpoint.secretPreview} · added {formatWhen(endpoint.createdAt)}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void sendTestWebhook(endpoint.id)}
                            disabled={webhookActionId !== null}
                            className="btn-primary btn-sm"
                          >
                            {webhookActionId === endpoint.id ? <Spinner /> : <Send className="h-4 w-4" />}
                            Send test event
                          </button>
                          {confirmDeleteId === endpoint.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void deleteWebhook(endpoint.id)}
                                disabled={webhookActionId !== null}
                                className="btn-secondary btn-sm text-danger"
                              >
                                {webhookActionId === endpoint.id ? <Spinner /> : <Trash2 className="h-4 w-4" />}
                                Confirm delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                disabled={webhookActionId !== null}
                                className="btn-secondary btn-sm"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(endpoint.id)}
                              disabled={webhookActionId !== null}
                              className="btn-secondary btn-sm text-danger"
                            >
                              <Trash2 className="h-4 w-4" /> Delete
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {(webhooks?.endpoints.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => void sendTestWebhook()}
                    disabled={webhookActionId !== null}
                    className="btn-secondary btn-sm mt-3"
                  >
                    {webhookActionId === 'all' ? <Spinner /> : <Send className="h-4 w-4" />}
                    Send test to all endpoints
                  </button>
                )}
              </div>

              <div className="min-w-0">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="label">Recent deliveries</div>
                  <span className="text-xs font-bold text-muted">{webhooks?.deliveries.length ?? 0} total</span>
                </div>
                {(webhooks?.deliveries.length ?? 0) === 0 ? (
                  <div className="surface-note">
                    No webhook deliveries yet. Send a test event or complete a test payment to trigger a signed
                    delivery.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {webhooks?.deliveries.slice(0, 25).map((delivery) => (
                      <div key={delivery.id} className="rounded-2xl border border-line bg-surface2 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="break-all text-sm font-extrabold">{delivery.eventType}</span>
                          <StatusBadge status={delivery.status} />
                        </div>
                        <div className="mt-1 break-all font-mono text-[11px] text-muted">
                          {webhookEndpointUrl.get(delivery.endpointId) ?? short(delivery.endpointId)}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-muted">
                          {formatWhen(delivery.createdAt)} · {delivery.attempts}{' '}
                          {delivery.attempts === 1 ? 'attempt' : 'attempts'}
                          {delivery.lastStatusCode ? ` · HTTP ${delivery.lastStatusCode}` : ''}
                        </div>
                        {delivery.lastError && (
                          <div className="mt-1 break-words text-xs font-semibold text-danger">
                            {delivery.lastError}
                          </div>
                        )}
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void retryDelivery(delivery.id)}
                            disabled={webhookActionId !== null}
                            className="btn-secondary btn-sm"
                          >
                            {webhookActionId === delivery.id ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
                            Retry delivery
                          </button>
                        </div>
                        <details className="mt-2.5">
                          <summary className="cursor-pointer text-xs font-bold text-muted hover:text-ink">
                            View payload
                          </summary>
                          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-line bg-surface p-2.5 font-mono text-[10.5px] leading-relaxed text-ink-soft">
                            {delivery.payload}
                          </pre>
                        </details>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Card>

          <div className="surface-note leading-relaxed">
            <span className="font-extrabold text-ink">Merchant API base.</span> Use your key server-side against{' '}
            <code className="font-mono text-xs">POST /api/v1/payments</code> with an{' '}
            <code className="font-mono text-xs">Idempotency-Key</code> header, then share{' '}
            <code className="font-mono text-xs">payment.checkoutUrl</code> or render the SDK checkout widget
            with <code className="font-mono text-xs">@colxpnd/sdk</code>. Full reference:{' '}
            <Link href="/developers" className="link">
              developer docs
            </Link>
            .
          </div>
        </div>
      )}
    </div>
  );
}
