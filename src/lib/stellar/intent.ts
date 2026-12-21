import crypto from 'node:crypto';
import { Keypair } from '@stellar/stellar-sdk';
import { i128ToBeBytes, u64ToBeBytes } from '@/lib/amount';

export const INTENT_DOMAIN = 'COLXPND_INTENT_V2|';
export const ORDER_DOMAIN = 'COLXPND_ORDER_V1|';

/** Stellar/Soroban network id = SHA-256 of the network passphrase. */
export function stellarNetworkId(passphrase: string): Buffer {
  return crypto.createHash('sha256').update(passphrase, 'utf8').digest();
}

/**
 * Exact byte-for-byte mirror of the adapter's `build_intent_message`:
 *   "COLXPND_INTENT_V2|" + adapter + "|" + networkId(32) + "|" +
 *   user + "|" + merchant + "|" + i128(amount, 16-byte BE) +
 *   u64(expiry, 8-byte BE) + nonce(32) + "|" + order_id
 *
 * The adapter address and network id bind the signature to this exact
 * deployment and network, preventing cross-deployment/cross-network replay.
 */
export function buildIntentMessage(params: {
  adapterAddress: string;
  networkId: Buffer;
  user: string;
  merchant: string;
  amountRaw: bigint;
  expiry: number;
  nonce: Buffer;
  orderId: string;
}): Buffer {
  if (params.nonce.length !== 32) throw new Error('nonce must be 32 bytes');
  if (params.networkId.length !== 32) throw new Error('networkId must be 32 bytes');
  return Buffer.concat([
    Buffer.from(INTENT_DOMAIN, 'utf8'),
    Buffer.from(params.adapterAddress, 'utf8'),
    Buffer.from('|', 'utf8'),
    params.networkId,
    Buffer.from('|', 'utf8'),
    Buffer.from(params.user, 'utf8'),
    Buffer.from('|', 'utf8'),
    Buffer.from(params.merchant, 'utf8'),
    Buffer.from('|', 'utf8'),
    i128ToBeBytes(params.amountRaw),
    u64ToBeBytes(params.expiry),
    params.nonce,
    Buffer.from('|', 'utf8'),
    Buffer.from(params.orderId, 'utf8'),
  ]);
}

/** Exact mirror of the adapter's `compute_order_hash`. */
export function computeOrderHash(merchant: string, orderId: string): Buffer {
  return crypto
    .createHash('sha256')
    .update(Buffer.from(`${ORDER_DOMAIN}${merchant}|${orderId}`, 'utf8'))
    .digest();
}

export function orderHashHex(merchant: string, orderId: string): string {
  return computeOrderHash(merchant, orderId).toString('hex');
}

export function createNonce(): Buffer {
  return crypto.randomBytes(32);
}

export function signIntentMessage(signer: Keypair, message: Buffer): Buffer {
  return Buffer.from(signer.sign(message));
}

export function verifyIntentSignature(publicKey: string, message: Buffer, signature: Buffer): boolean {
  try {
    return Keypair.fromPublicKey(publicKey).verify(message, signature);
  } catch {
    return false;
  }
}
