import crypto from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db/client';
import {
  merchants,
  orders,
  paymentIntents,
  transactions,
  type Merchant,
  type PaymentIntent,
  type TransactionRecord,
} from '@/lib/db/schema';
import { ApiError } from '@/lib/errors';
import {
  fetchChainTransaction,
  parseActionFromTransaction,
  parseSignedTransaction,
  submitSignedTransaction as submitOnChain,
  verifyActionEvents,
  type EventVerification,
  type ParsedAction,
  type ParsedContractEvent,
  type SubmitResult,
} from '@/lib/stellar/tx';
import { publicPaymentIntent, type PublicPaymentIntent } from './payments';
import { emitPaymentEvent } from './webhooks';

export interface TransactionView {
  id: string;
  hash: string;
  kind: string;
  wallet: string;
  status: string;
  ledger: number | null;
  amountRaw: string | null;
  asset: string | null;
  orderRef: string | null;
  paymentIntentId: string | null;
  error: string | null;
  explorerUrl: string;
  createdAt: number;
  verifiedAt: number | null;
  metadata: Record<string, unknown> | null;
}

function parseMeta(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function transactionView(row: TransactionRecord): TransactionView {
  const c = getConfig();
  return {
    id: row.id,
    hash: row.hash,
    kind: row.kind,
    wallet: row.wallet,
    status: row.status,
    ledger: row.ledger,
    amountRaw: row.amountRaw,
    asset: row.asset,
    orderRef: row.orderRef,
    paymentIntentId: row.paymentIntentId,
    error: row.error,
    explorerUrl: `${c.explorerBaseUrl}/tx/${row.hash}`,
    createdAt: row.createdAt,
    verifiedAt: row.verifiedAt,
    metadata: parseMeta(row.metadata),
  };
}

interface AppliedResult {
  transaction: TransactionView;
  payment?: PublicPaymentIntent;
  newlyPaid?: boolean;
}

function needsVerification(action: ParsedAction, verification: EventVerification): boolean {
  switch (action.kind) {
    case 'quick_borrow':
      return verification.matchedAdapterEvent && verification.matchedUsdcTransfer;
    case 'borrow_and_pay':
      return verification.matchedAdapterEvent && verification.matchedUsdcTransfer;
    case 'repay':
      return verification.matchedAdapterEvent && verification.matchedUsdcTransfer;
    case 'withdraw_collateral':
      return verification.matchedAdapterEvent;
    case 'repay_and_withdraw':
      return verification.matchedAdapterEvent && verification.matchedUsdcTransfer;
    case 'usdc_transfer':
      return verification.matchedUsdcTransfer;
    case 'register_merchant':
      return verification.matchedAdapterEvent;
    default:
      return false;
  }
}

function metaField(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key];
  return typeof value === 'string' ? value : null;
}

/** Matches the latest prepared hash or any previously prepared hash for the intent. */
function metaHasPreparedHash(meta: Record<string, unknown>, hash: string): boolean {
  if (metaField(meta, 'preparedTxHash') === hash) return true;
  const hashes = meta.preparedTxHashes;
  return Array.isArray(hashes) && hashes.includes(hash);
}

export async function applyChainResult(input: {
  hash: string;
  status: 'SUCCESS' | 'FAILED' | 'PENDING' | 'NOT_FOUND';
  action: ParsedAction | null;
  events?: ParsedContractEvent[];
  verified?: EventVerification;
  ledger?: number;
  error?: string;
}): Promise<AppliedResult | null> {
  const { hash, action } = input;
  const db = getDb();
  const now = Date.now();
  const c = getConfig();

  if (input.status === 'NOT_FOUND') {
    const existing = db.select().from(transactions).where(eq(transactions.hash, hash)).get();
    if (!existing) return null;
    return { transaction: transactionView(existing) };
  }

  let webhookIntent: PaymentIntent | null = null;
  let webhookMerchant: Merchant | null = null;
  let webhookType: 'payment.paid' | 'payment.failed' | null = null;
  let newlyPaid = false;

  const applied = db.transaction((tx) => {
    const existingTx = tx.select().from(transactions).where(eq(transactions.hash, hash)).get();
    const existingMeta = parseMeta(existingTx?.metadata ?? null) ?? {};
    const priorAction = (existingMeta.action as ParsedAction | undefined) ?? undefined;
    const effectiveAction = action ?? priorAction ?? null;
    if (!effectiveAction) {
      throw new ApiError(422, 'unknown_action', 'Unable to determine the on-chain operation for this transaction.');
    }

    let merchant: Merchant | null = null;
    let intent: PaymentIntent | null = null;
    if (effectiveAction.merchant) {
      merchant = tx.select().from(merchants).where(eq(merchants.walletAddress, effectiveAction.merchant)).get() ?? null;
    }
    if (merchant) {
      if (effectiveAction.kind === 'borrow_and_pay' && effectiveAction.orderId) {
        const candidate = tx
          .select()
          .from(paymentIntents)
          .where(
            and(
              eq(paymentIntents.merchantId, merchant.id),
              eq(paymentIntents.orderRef, effectiveAction.orderId),
            ),
          )
          .get();
        if (candidate) {
          const candidateMeta = parseMeta(candidate.metadata) ?? {};
          // For pending/failed results require the prepared tx hash to avoid
          // associating an older attempt with a freshly prepared attempt.
          if (input.status === 'SUCCESS') {
            // Tie the settled chain action to the exact intent terms. On-chain
            // the adapter already enforces the attestor signature over
            // (user, merchant, amount, expiry, order_id); re-checking here
            // prevents a mismatched action from ever marking the wrong intent.
            const walletMatches =
              !candidate.customerWallet || candidate.customerWallet === effectiveAction.wallet;
            const amountMatches = candidate.amountRaw === effectiveAction.amountRaw;
            const orderHashMatches =
              !candidate.orderHash || candidate.orderHash === effectiveAction.orderHash;
            if (walletMatches && amountMatches && orderHashMatches) {
              intent = candidate;
            }
          } else if (metaHasPreparedHash(candidateMeta, hash)) {
            intent = candidate;
          }
        }
      } else if (effectiveAction.kind === 'usdc_transfer') {
        const candidates = tx
          .select()
          .from(paymentIntents)
          .where(
            and(
              eq(paymentIntents.merchantId, merchant.id),
              eq(paymentIntents.amountRaw, effectiveAction.amountRaw ?? ''),
              eq(paymentIntents.customerWallet, effectiveAction.wallet),
              inArray(paymentIntents.status, ['pending', 'processing']),
            ),
          )
          .all();
        intent =
          candidates.find((candidate) =>
            metaHasPreparedHash(parseMeta(candidate.metadata) ?? {}, hash),
          ) ?? null;
      }
    }

    let finalStatus = 'submitted';
    let errorMessage: string | null = null;
    let verificationOk = true;
    let verification: EventVerification | undefined;

    if (input.status === 'PENDING') {
      finalStatus = 'submitted';
    } else if (input.status === 'FAILED') {
      finalStatus = 'failed';
      errorMessage = input.error ?? 'Transaction failed on-chain.';
    } else {
      // SUCCESS: verify operation + USDC transfer events before marking anything paid.
      verification = input.verified ?? verifyActionEvents(effectiveAction, input.events ?? []);
      verificationOk = needsVerification(effectiveAction, verification);
      if (!verificationOk) {
        finalStatus = 'unverified';
        errorMessage = 'On-chain event verification did not match the expected operation.';
      } else {
        finalStatus = 'success';
      }
    }

    const txId = existingTx?.id ?? `tx_${crypto.randomBytes(10).toString('hex')}`;
    const metadata = {
      ...existingMeta,
      action: effectiveAction,
      verification: verification
        ? {
            matchedAdapterEvent: verification.matchedAdapterEvent,
            matchedUsdcTransfer: verification.matchedUsdcTransfer,
            merchantReceivedRaw: verification.merchantReceivedRaw ?? null,
          }
        : null,
      verificationOk,
    };
    const asset =
      effectiveAction.asset ??
      effectiveAction.collateralAsset ??
      (effectiveAction.kind === 'usdc_transfer' || effectiveAction.kind === 'borrow_and_pay' || effectiveAction.kind === 'repay' || effectiveAction.kind === 'repay_and_withdraw'
        ? c.usdcAddress
        : null);

    const record: TransactionRecord = {
      id: txId,
      hash,
      kind: effectiveAction.kind,
      wallet: effectiveAction.wallet,
      merchantId: existingTx?.merchantId ?? merchant?.id ?? null,
      paymentIntentId: existingTx?.paymentIntentId ?? intent?.id ?? null,
      status: finalStatus,
      ledger: input.ledger ?? existingTx?.ledger ?? null,
      amountRaw:
        effectiveAction.amountRaw ??
        (effectiveAction.kind === 'withdraw_collateral' ? effectiveAction.withdrawAmountRaw ?? null : null),
      asset,
      orderRef: effectiveAction.orderId ?? existingTx?.orderRef ?? null,
      error: errorMessage,
      metadata: JSON.stringify(metadata),
      createdAt: existingTx?.createdAt ?? now,
      submittedAt: existingTx?.submittedAt ?? now,
      verifiedAt: finalStatus === 'success' || finalStatus === 'failed' || finalStatus === 'unverified' ? now : null,
    };

    if (existingTx) {
      tx.update(transactions).set(record).where(eq(transactions.id, txId)).run();
    } else {
      tx.insert(transactions).values(record).run();
    }

    if (effectiveAction.kind === 'register_merchant' && finalStatus === 'success' && merchant) {
      const nowRegistered = merchant.walletAddress === effectiveAction.wallet;
      if (nowRegistered) {
        tx.update(merchants)
          .set({
            status: 'active',
            onChainRegisteredAt: now,
            registrationTxHash: hash,
            updatedAt: now,
          })
          .where(eq(merchants.id, merchant.id))
          .run();
      }
    }

    if (intent && merchant) {
      if (input.status === 'PENDING') {
        if (intent.status === 'pending') {
          tx.update(paymentIntents)
            .set({ status: 'processing', txHash: hash, updatedAt: now })
            .where(eq(paymentIntents.id, intent.id))
            .run();
          intent = { ...intent, status: 'processing', txHash: hash, updatedAt: now };
        }
      } else if (input.status === 'FAILED') {
        if (intent.status === 'pending' || intent.status === 'processing') {
          tx.update(paymentIntents)
            .set({ status: 'failed', failureReason: errorMessage, txHash: hash, updatedAt: now })
            .where(eq(paymentIntents.id, intent.id))
            .run();
          tx.update(orders)
            .set({ status: 'failed', updatedAt: now })
            .where(eq(orders.paymentIntentId, intent.id))
            .run();
          intent = { ...intent, status: 'failed', failureReason: errorMessage, txHash: hash, updatedAt: now };
          webhookIntent = intent;
          webhookMerchant = merchant;
          webhookType = 'payment.failed';
        }
      } else if (finalStatus === 'success') {
        if (intent.status !== 'paid') {
          tx.update(paymentIntents)
            .set({
              status: 'paid',
              txHash: hash,
              paidAt: now,
              failureReason: null,
              customerWallet: effectiveAction.wallet,
              updatedAt: now,
            })
            .where(eq(paymentIntents.id, intent.id))
            .run();
          tx.update(orders)
            .set({ status: 'paid', customerWallet: effectiveAction.wallet, updatedAt: now })
            .where(eq(orders.paymentIntentId, intent.id))
            .run();
          intent = {
            ...intent,
            status: 'paid',
            txHash: hash,
            paidAt: now,
            failureReason: null,
            customerWallet: effectiveAction.wallet,
            updatedAt: now,
          };
          newlyPaid = true;
          webhookIntent = intent;
          webhookMerchant = merchant;
          webhookType = 'payment.paid';
        }
      }
    }

    return { record, intent, merchant };
  });

  if (webhookIntent && webhookMerchant && webhookType) {
    try {
      await emitPaymentEvent(webhookIntent, webhookMerchant, webhookType);
    } catch (err) {
      console.error('[colxpnd] webhook delivery error:', err);
    }
  }

  const result: AppliedResult = {
    transaction: transactionView(applied.record),
    newlyPaid,
  };
  if (applied.intent && applied.merchant) {
    result.payment = publicPaymentIntent(applied.intent, applied.merchant);
  }
  return result;
}

export async function processSignedTransaction(signedXdr: string): Promise<AppliedResult> {
  const tx = parseSignedTransaction(signedXdr);
  const preParsedAction = parseActionFromTransaction(tx);
  const result: SubmitResult = await submitOnChain(signedXdr);
  const applied = await applyChainResult({
    hash: result.hash,
    status: result.status,
    action: result.action ?? preParsedAction,
    events: result.events,
    verified: result.verified,
    ledger: result.ledger,
    error: result.error,
  });
  if (!applied) {
    throw new ApiError(500, 'transaction_record_failed', 'Could not persist the transaction record.');
  }
  return applied;
}

export async function refreshTransaction(hash: string): Promise<AppliedResult> {
  if (!/^[0-9a-f]{64}$/i.test(hash)) {
    throw new ApiError(400, 'invalid_hash', 'Transaction hash must be 64 hex characters.');
  }
  const db = getDb();
  const existing = db.select().from(transactions).where(eq(transactions.hash, hash)).get();
  if (!existing) {
    throw new ApiError(404, 'transaction_not_found', 'Transaction was not found.');
  }
  const finalStatuses = ['success', 'failed', 'unverified'];
  if (finalStatuses.includes(existing.status)) {
    const merchant = existing.merchantId
      ? db.select().from(merchants).where(eq(merchants.id, existing.merchantId)).get() ?? null
      : null;
    const intent = existing.paymentIntentId
      ? db.select().from(paymentIntents).where(eq(paymentIntents.id, existing.paymentIntentId)).get() ?? null
      : null;
    return {
      transaction: transactionView(existing),
      payment: merchant && intent ? publicPaymentIntent(intent, merchant) : undefined,
    };
  }
  const meta = parseMeta(existing.metadata);
  const action = (meta?.action as ParsedAction | undefined) ?? null;
  if (!action) {
    throw new ApiError(422, 'unknown_action', 'Transaction action metadata is missing.');
  }
  const chain = await fetchChainTransaction(hash);
  if (chain.status === 'NOT_FOUND') {
    return { transaction: transactionView(existing) };
  }
  const applied = await applyChainResult({
    hash,
    status: chain.status,
    action,
    events: chain.events,
    ledger: chain.ledger,
    error: chain.error,
  });
  if (!applied) throw new ApiError(500, 'transaction_record_failed', 'Could not update the transaction record.');
  return applied;
}

export function listWalletTransactions(wallet: string, limit = 20): TransactionView[] {
  const rows = getDb()
    .select()
    .from(transactions)
    .where(eq(transactions.wallet, wallet))
    .orderBy(desc(transactions.createdAt))
    .limit(Math.min(limit, 100))
    .all();
  return rows.map(transactionView);
}

export function listAllTransactions(limit = 100): TransactionView[] {
  const rows = getDb()
    .select()
    .from(transactions)
    .orderBy(desc(transactions.createdAt))
    .limit(Math.min(limit, 200))
    .all();
  return rows.map(transactionView);
}
