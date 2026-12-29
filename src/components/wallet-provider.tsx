'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import albedo from '@albedo-link/intent';
import { KitEventType, Networks, StellarWalletsKit } from '@creit.tech/stellar-wallets-kit';
import { defaultModules } from '@creit.tech/stellar-wallets-kit/modules/utils';

interface WalletContextValue {
  address: string | null;
  connecting: boolean;
  ready: boolean;
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  signTransaction: (xdr: string, networkPassphrase?: string) => Promise<string>;
  signMessage: (message: string, networkPassphrase?: string) => Promise<string>;
  clearError: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);
let kitInitialized = false;
let selectedWalletId: string | null = null;

function friendlyWalletError(err: unknown): string {
  const raw =
    err instanceof Error ? err.message : typeof err === 'string' ? err : 'Wallet request failed.';
  if (/user (declined|rejected)|denied|rejected/i.test(raw)) return 'Request was declined in your wallet.';
  if (/not installed|not available|not found/i.test(raw)) return 'That wallet is not available in this browser. Try another wallet or install Freighter.';
  if (/does not support.*signMessage|not support.*signMessage/i.test(raw)) {
    return 'This wallet does not support sign-in message signing. Choose a wallet that supports sign-in message signing, such as Albedo, Freighter, xBull or Lobstr.';
  }
  if (/network/i.test(raw)) return 'Your wallet network does not match Stellar testnet. Switch it to Testnet and try again.';
  return raw || 'Wallet request failed.';
}

function isAlbedoSelected(): boolean {
  if (selectedWalletId) return selectedWalletId === 'albedo';
  try {
    return window.localStorage.getItem('@StellarWalletsKit/selectedModuleId') === 'albedo';
  } catch {
    return false;
  }
}

function ensureKit() {
  if (kitInitialized || typeof window === 'undefined') return;
  StellarWalletsKit.init({
    modules: defaultModules(),
    network: Networks.TESTNET,
    authModal: { hideUnsupportedWallets: true },
  });
  StellarWalletsKit.on(KitEventType.WALLET_SELECTED, (event) => {
    selectedWalletId = event.payload.id ?? null;
  });
  kitInitialized = true;
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    ensureKit();
    (async () => {
      try {
        const result = await StellarWalletsKit.getAddress();
        if (mounted.current && result?.address && /^G[A-Z2-7]{55}$/.test(result.address)) {
          setAddress(result.address);
        }
      } catch {
        // No previous wallet session — user will connect when ready.
      } finally {
        if (mounted.current) setReady(true);
      }
    })();
    return () => {
      mounted.current = false;
    };
  }, []);

  const connect = useCallback(async () => {
    setError(null);
    setConnecting(true);
    try {
      ensureKit();
      const result = await StellarWalletsKit.authModal();
      if (!result?.address) throw new Error('No wallet address was returned.');
      setAddress(result.address);
    } catch (err) {
      setError(friendlyWalletError(err));
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnect = useCallback(async () => {
    setError(null);
    try {
      await StellarWalletsKit.disconnect();
    } catch {
      // Clearing local state is sufficient even if the wallet ignores disconnect.
    }
    setAddress(null);
  }, []);

  const signTransaction = useCallback(
    async (xdr: string, networkPassphrase?: string) => {
      if (!address) throw new Error('Connect a Stellar wallet first.');
      ensureKit();
      try {
        const result = await StellarWalletsKit.signTransaction(xdr, {
          address,
          networkPassphrase: networkPassphrase || Networks.TESTNET,
        });
        return result.signedTxXdr;
      } catch (err) {
        throw new Error(friendlyWalletError(err));
      }
    },
    [address],
  );

  const signMessage = useCallback(
    async (message: string, networkPassphrase?: string) => {
      if (!address) throw new Error('Connect a Stellar wallet first.');
      ensureKit();
      try {
        // Albedo signs SHA-256(pubkey + ":" + message), which the backend verifies.
        // Stellar Wallets Kit exposes Albedo for transactions but not for SEP-43 message signing.
        if (isAlbedoSelected()) {
          const result = await albedo.signMessage({ message, pubkey: address });
          if (!result?.message_signature) throw new Error('Wallet did not return a message signature.');
          return result.message_signature;
        }
        const result = await StellarWalletsKit.signMessage(message, {
          address,
          networkPassphrase: networkPassphrase || Networks.TESTNET,
        });
        if (!result?.signedMessage) throw new Error('Wallet did not return a message signature.');
        return result.signedMessage;
      } catch (err) {
        throw new Error(friendlyWalletError(err));
      }
    },
    [address],
  );

  const value = useMemo<WalletContextValue>(
    () => ({
      address,
      connecting,
      ready,
      error,
      connect,
      disconnect,
      signTransaction,
      signMessage,
      clearError: () => setError(null),
    }),
    [address, connecting, ready, error, connect, disconnect, signTransaction, signMessage],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used inside WalletProvider');
  return ctx;
}
