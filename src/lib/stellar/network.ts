import { Horizon, Keypair, Networks, rpc } from '@stellar/stellar-sdk';
import { getConfig } from '@/lib/config';

let rpcServer: rpc.Server | null = null;
let horizonServer: Horizon.Server | null = null;

export function getRpcServer(): rpc.Server {
  if (!rpcServer) {
    rpcServer = new rpc.Server(getConfig().rpcUrl);
  }
  return rpcServer;
}

export function getHorizonServer(): Horizon.Server {
  if (!horizonServer) {
    const c = getConfig();
    horizonServer = new Horizon.Server(c.horizonUrl);
  }
  return horizonServer;
}

export interface BlendNetwork {
  rpc: string;
  passphrase: string;
}

export function getBlendNetwork(): BlendNetwork {
  const c = getConfig();
  return { rpc: c.rpcUrl, passphrase: c.networkPassphrase };
}

export function networkPassphrase(): string {
  const c = getConfig();
  return c.network === 'public' ? Networks.PUBLIC : Networks.TESTNET;
}

/** Validate that a string looks like a Stellar account (G...) or contract (C...) address. */
export function isValidAccountAddress(address: string): boolean {
  if (!address || !/^G[A-Z2-7]{55}$/.test(address)) return false;
  try {
    Keypair.fromPublicKey(address);
    return true;
  } catch {
    return false;
  }
}

export function isValidContractAddress(address: string): boolean {
  return Boolean(address && /^C[A-Z2-7]{55}$/.test(address));
}
