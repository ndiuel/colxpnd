import {
  FeeBumpTransaction,
  StrKey,
  Transaction,
  TransactionBuilder,
  scValToNative,
} from '@stellar/stellar-sdk';
import { getConfig } from '@/lib/config';
import { ApiError } from '@/lib/errors';
import { getRpcServer } from './network';
import { computeOrderHash } from './intent';

export type TxKind =
  | 'quick_borrow'
  | 'borrow_and_pay'
  | 'repay'
  | 'withdraw_collateral'
  | 'repay_and_withdraw'
  | 'usdc_transfer'
  | 'register_merchant'
  | 'unknown';

export interface ParsedAction {
  kind: TxKind;
  contractId: string;
  wallet: string;
  merchant?: string;
  amountRaw?: string;
  orderId?: string;
  orderHash?: string;
  collateralAsset?: string;
  collateralAmountRaw?: string;
  expiry?: number;
  nonce?: string;
  asset?: string;
  withdrawAmountRaw?: string;
}

export interface ParsedContractEvent {
  contractId: string;
  topics: unknown[];
  data: unknown;
  rawTopics: unknown[];
  rawData: unknown;
}

export interface ChainResult {
  hash: string;
  status: 'SUCCESS' | 'FAILED' | 'NOT_FOUND';
  ledger?: number;
  createdAt?: number;
  action: ParsedAction | null;
  events: ParsedContractEvent[];
  resultXdr?: string;
  error?: string;
  raw?: unknown;
}

function hexOf(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === 'string') return /^[0-9a-fA-F]+$/.test(value) ? value.toLowerCase() : undefined;
  if (value instanceof Uint8Array || Buffer.isBuffer(value)) return Buffer.from(value).toString('hex');
  if (Array.isArray(value)) return Buffer.from(value).toString('hex');
  if (typeof value === 'object' && 'value' in (value as Record<string, unknown>)) {
    return hexOf((value as { value: unknown }).value);
  }
  return undefined;
}

function contractIdFromScAddress(scAddress: any): string | null {
  try {
    const raw = scAddress?.contractId?.value ?? scAddress?.contractId;
    if (!raw) return null;
    return StrKey.encodeContract(Buffer.from(raw));
  } catch {
    return null;
  }
}

function normalizeContractId(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return String(JSON.parse(JSON.stringify(value)));
  } catch {
    return String(value ?? '');
  }
}

export function parseActionFromTransaction(tx: Transaction): ParsedAction | null {
  const c = getConfig();
  for (const op of tx.operations as any[]) {
    if (op?.type !== 'invokeHostFunction') continue;
    const invoke = op?.func?.invokeContract;
    if (!invoke) continue;
    const contractId = contractIdFromScAddress(invoke.contractAddress);
    if (!contractId) continue;
    const fnBytes = invoke.functionName?.bytes ?? invoke.functionName;
    const fn = Buffer.from(fnBytes instanceof Uint8Array ? fnBytes : []).toString('utf8');
    const args = (invoke.args ?? []).map((arg: any) => scValToNative(arg));

    if (contractId === c.adapterAddress) {
      switch (fn) {
        case 'register_merchant':
          return {
            kind: 'register_merchant',
            contractId,
            wallet: String(args[0]),
            merchant: String(args[0]),
          };
        case 'quick_borrow':
          return {
            kind: 'quick_borrow',
            contractId,
            wallet: String(args[0]),
            collateralAsset: String(args[1]),
            collateralAmountRaw: String(args[2]),
            amountRaw: String(args[3]),
          };
        case 'borrow_and_pay': {
          const orderIdBytes = args[3];
          const orderId = Buffer.from(orderIdBytes).toString('utf8');
          const merchant = String(args[1]);
          return {
            kind: 'borrow_and_pay',
            contractId,
            wallet: String(args[0]),
            merchant,
            orderId,
            amountRaw: String(args[2]),
            orderHash: computeOrderHash(merchant, orderId).toString('hex'),
            collateralAsset: String(args[4]),
            collateralAmountRaw: String(args[5]),
            expiry: Number(args[6]),
            nonce: hexOf(args[7]),
          };
        }
        case 'repay':
          return {
            kind: 'repay',
            contractId,
            wallet: String(args[0]),
            amountRaw: String(args[1]),
          };
        case 'withdraw_collateral':
          return {
            kind: 'withdraw_collateral',
            contractId,
            wallet: String(args[0]),
            asset: String(args[1]),
            withdrawAmountRaw: String(args[2]),
          };
        case 'repay_and_withdraw':
          return {
            kind: 'repay_and_withdraw',
            contractId,
            wallet: String(args[0]),
            amountRaw: String(args[1]),
            asset: String(args[2]),
            withdrawAmountRaw: String(args[3]),
          };
        default:
          return { kind: 'unknown', contractId, wallet: tx.source };
      }
    }

    if (contractId === c.usdcAddress && fn === 'transfer') {
      return {
        kind: 'usdc_transfer',
        contractId,
        wallet: String(args[0]),
        merchant: String(args[1]),
        amountRaw: String(args[2]),
      };
    }
  }
  return null;
}

export function decodeContractEvents(response: any): ParsedContractEvent[] {
  const groups = response?.events?.contractEventsXdr;
  if (!Array.isArray(groups)) return [];
  const flat = groups.flat();
  const out: ParsedContractEvent[] = [];
  for (const ev of flat) {
    try {
      const topics = ev?.body?.v0?.topics ?? [];
      const data = ev?.body?.v0?.data;
      out.push({
        contractId: normalizeContractId(ev?.contractId),
        topics: topics.map((t: any) => scValToNative(t)),
        data: data !== undefined ? scValToNative(data) : null,
        rawTopics: topics,
        rawData: data,
      });
    } catch {
      // Skip events we cannot decode; never fabricate verification from them.
    }
  }
  return out;
}

export interface EventVerification {
  matchedAdapterEvent: boolean;
  matchedUsdcTransfer: boolean;
  adapterEvent?: { topics: unknown[]; data: unknown };
  merchantReceivedRaw?: string;
}

function asBigIntString(value: unknown): string | undefined {
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number') return BigInt(Math.trunc(value)).toString();
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return value;
  return undefined;
}

/**
 * Cryptographically-grounded verification of the operation from on-chain
 * contract events: checks the COLXPND adapter event and the USDC transfer
 * emitted in the same successful transaction.
 */
export function verifyActionEvents(action: ParsedAction, events: ParsedContractEvent[]): EventVerification {
  const c = getConfig();
  const result: EventVerification = { matchedAdapterEvent: false, matchedUsdcTransfer: false };

  const adapterEvents = events.filter((e) => e.contractId === action.contractId);

  if (action.kind === 'register_merchant') {
    const ev = adapterEvents.find(
      (e) => e.topics[0] === 'merchant_registered' && e.topics[1] === action.wallet,
    );
    if (ev) {
      result.matchedAdapterEvent = true;
      result.adapterEvent = { topics: ev.topics, data: ev.data };
    }
    result.matchedUsdcTransfer = true;
  } else if (action.kind === 'quick_borrow') {
    const ev = adapterEvents.find((e) => e.topics[0] === 'quick_borrow');
    if (ev && ev.topics[1] === action.wallet) {
      const data = ev.data as unknown[];
      if (
        Array.isArray(data) &&
        String(data[0]) === action.collateralAsset &&
        asBigIntString(data[1]) === action.collateralAmountRaw &&
        asBigIntString(data[2]) === action.amountRaw
      ) {
        result.matchedAdapterEvent = true;
        result.adapterEvent = { topics: ev.topics, data: ev.data };
      }
    }
    const transfer = events.find(
      (e) =>
        e.contractId === c.usdcAddress &&
        e.topics[0] === 'transfer' &&
        e.topics[1] === c.poolAddress &&
        e.topics[2] === action.wallet &&
        asBigIntString(e.data) === action.amountRaw,
    );
    result.matchedUsdcTransfer = Boolean(transfer);
  } else if (action.kind === 'borrow_and_pay') {
    const ev = adapterEvents.find((e) => e.topics[0] === 'borrow_pay');
    if (ev && ev.topics[1] === action.wallet && ev.topics[2] === action.merchant) {
      const data = ev.data as unknown[];
      const orderHashFromEvent = hexOf(data?.[1]);
      if (
        Array.isArray(data) &&
        asBigIntString(data[0]) === action.amountRaw &&
        orderHashFromEvent === action.orderHash &&
        String(data[2]) === action.collateralAsset &&
        asBigIntString(data[3]) === action.collateralAmountRaw &&
        Number(data[4]) === action.expiry
      ) {
        result.matchedAdapterEvent = true;
        result.adapterEvent = { topics: ev.topics, data: ev.data };
      }
    }
    const transfer = events.find(
      (e) =>
        e.contractId === c.usdcAddress &&
        e.topics[0] === 'transfer' &&
        e.topics[1] === c.poolAddress &&
        e.topics[2] === action.merchant &&
        asBigIntString(e.data) === action.amountRaw,
    );
    result.matchedUsdcTransfer = Boolean(transfer);
    if (transfer) result.merchantReceivedRaw = asBigIntString(transfer.data);
  } else if (action.kind === 'repay') {
    const ev = adapterEvents.find((e) => e.topics[0] === 'repay' && e.topics[1] === action.wallet);
    if (ev && asBigIntString(ev.data) === action.amountRaw) {
      result.matchedAdapterEvent = true;
      result.adapterEvent = { topics: ev.topics, data: ev.data };
    }
    result.matchedUsdcTransfer = events.some(
      (e) =>
        e.contractId === c.usdcAddress &&
        e.topics[0] === 'transfer' &&
        e.topics[1] === action.wallet &&
        e.topics[2] === c.poolAddress &&
        BigInt(asBigIntString(e.data) ?? '0') >= BigInt(action.amountRaw ?? '0'),
    );
  } else if (action.kind === 'withdraw_collateral') {
    const ev = adapterEvents.find(
      (e) =>
        e.topics[0] === 'withdraw' &&
        e.topics[1] === action.wallet,
    );
    if (ev) {
      const data = ev.data as unknown[];
      if (Array.isArray(data) && String(data[0]) === action.asset && asBigIntString(data[1]) === action.withdrawAmountRaw) {
        result.matchedAdapterEvent = true;
        result.adapterEvent = { topics: ev.topics, data: ev.data };
      }
    }
    result.matchedUsdcTransfer = true;
  } else if (action.kind === 'repay_and_withdraw') {
    const ev = adapterEvents.find(
      (e) => e.topics[0] === 'repay_withdraw' && e.topics[1] === action.wallet,
    );
    if (ev) {
      const data = ev.data as unknown[];
      if (
        Array.isArray(data) &&
        asBigIntString(data[0]) === action.amountRaw &&
        String(data[1]) === action.asset &&
        asBigIntString(data[2]) === action.withdrawAmountRaw
      ) {
        result.matchedAdapterEvent = true;
        result.adapterEvent = { topics: ev.topics, data: ev.data };
      }
    }
    result.matchedUsdcTransfer = events.some(
      (e) =>
        e.contractId === c.usdcAddress &&
        e.topics[0] === 'transfer' &&
        e.topics[1] === action.wallet &&
        e.topics[2] === c.poolAddress &&
        BigInt(asBigIntString(e.data) ?? '0') >= BigInt(action.amountRaw ?? '0'),
    );
  } else if (action.kind === 'usdc_transfer') {
    const transfer = events.find(
      (e) =>
        e.contractId === c.usdcAddress &&
        e.topics[0] === 'transfer' &&
        e.topics[1] === action.wallet &&
        e.topics[2] === action.merchant &&
        asBigIntString(e.data) === action.amountRaw,
    );
    result.matchedUsdcTransfer = Boolean(transfer);
    result.matchedAdapterEvent = true;
    if (transfer) result.merchantReceivedRaw = asBigIntString(transfer.data);
  }

  return result;
}

export function parseSignedTransaction(signedXdr: string): Transaction {
  const c = getConfig();
  let parsed: Transaction | FeeBumpTransaction;
  try {
    parsed = TransactionBuilder.fromXDR(signedXdr, c.networkPassphrase);
  } catch {
    throw new ApiError(400, 'invalid_xdr', 'The signed transaction XDR could not be decoded.');
  }
  if (parsed instanceof FeeBumpTransaction) {
    throw new ApiError(400, 'unsupported_transaction', 'Fee-bump transactions are not supported. The user wallet must be the transaction source.');
  }
  return parsed;
}

export interface SubmitResult {
  hash: string;
  status: 'SUCCESS' | 'FAILED' | 'PENDING';
  action: ParsedAction;
  events: ParsedContractEvent[];
  verified?: EventVerification;
  ledger?: number;
  error?: string;
}

export async function submitSignedTransaction(signedXdr: string): Promise<SubmitResult> {
  const tx = parseSignedTransaction(signedXdr);
  if (!tx.signatures || tx.signatures.length === 0) {
    throw new ApiError(400, 'unsigned_transaction', 'The transaction must be signed by the wallet before submission.');
  }
  const c = getConfig();
  const action = parseActionFromTransaction(tx);
  if (!action || action.kind === 'unknown') {
    throw new ApiError(400, 'unsupported_transaction', 'Only COLXPND adapter operations and USDC transfers can be submitted.');
  }
  if (tx.operations.length !== 1) {
    throw new ApiError(400, 'unsupported_transaction', 'Transactions must contain exactly one COLXPND operation.');
  }
  const allowedContract =
    action.kind === 'usdc_transfer' ? c.usdcAddress : c.adapterAddress;
  if (!allowedContract || action.contractId !== allowedContract) {
    throw new ApiError(400, 'unsupported_transaction', 'The invoked contract is not allowed for this operation.');
  }
  if (tx.source !== action.wallet) {
    throw new ApiError(400, 'invalid_source', 'The connected wallet must be the transaction source and authorizer.');
  }
  const hash = Buffer.from(tx.hash()).toString('hex');
  const server = getRpcServer();
  let send;
  try {
    send = await server.sendTransaction(tx);
  } catch (err) {
    throw new ApiError(502, 'submission_failed', 'Could not reach Stellar RPC to submit the transaction.', {
      detail: err instanceof Error ? err.message : String(err),
    });
  }
  if (send.status === 'ERROR') {
    const sendAny = send as unknown as { errorResultXdr?: string; errorResult?: unknown };
    throw new ApiError(422, 'submission_rejected', 'Stellar rejected the transaction before execution.', {
      errorResultXdr: sendAny.errorResultXdr ?? sendAny.errorResult ?? null,
    });
  }

  // Poll briefly for a ledger result. The client can keep polling the status endpoint.
  const deadline = Date.now() + 9_000;
  while (Date.now() < deadline) {
    const result: any = await server.getTransaction(hash);
    if (result?.status === 'SUCCESS') {
      const events = decodeContractEvents(result);
      const verified = verifyActionEvents(action, events);
      return {
        hash,
        status: 'SUCCESS',
        action,
        events,
        verified,
        ledger: result.ledger,
      };
    }
    if (result?.status === 'FAILED') {
      return {
        hash,
        status: 'FAILED',
        action,
        events: decodeContractEvents(result),
        error: 'Transaction failed on-chain.',
      };
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }

  return { hash, status: 'PENDING', action, events: [] };
}

export async function fetchChainTransaction(hash: string): Promise<ChainResult> {
  const server = getRpcServer();
  const result: any = await server.getTransaction(hash);
  if (!result || result.status === 'NOT_FOUND') {
    return { hash, status: 'NOT_FOUND', action: null, events: [] };
  }
  if (result.status === 'SUCCESS') {
    return {
      hash,
      status: 'SUCCESS',
      ledger: result.ledger,
      createdAt: result.createdAt,
      action: null,
      events: decodeContractEvents(result),
      raw: result,
    };
  }
  return {
    hash,
    status: 'FAILED',
    ledger: result.ledger,
    action: null,
    events: decodeContractEvents(result),
    error: 'Transaction failed on-chain.',
    raw: result,
  };
}
