import {
  Address,
  Contract,
  Keypair,
  TransactionBuilder,
  nativeToScVal,
  xdr,
} from '@stellar/stellar-sdk';
import { ApiError } from '@/lib/errors';
import { getConfig } from '@/lib/config';
import { getRpcServer } from './network';

export type TxKind =
  | 'quick_borrow'
  | 'borrow_and_pay'
  | 'repay'
  | 'withdraw_collateral'
  | 'repay_and_withdraw'
  | 'usdc_transfer'
  | 'register_merchant';

const BASE_FEE = '100000';
const TX_TIMEOUT_SECONDS = 180;

function addr(value: string): xdr.ScVal {
  return new Address(value).toScVal();
}

function i128(value: bigint | string): xdr.ScVal {
  return nativeToScVal(BigInt(value), { type: 'i128' });
}

function u64(value: bigint | number): xdr.ScVal {
  return nativeToScVal(BigInt(value), { type: 'u64' });
}

function bytes(value: Buffer): xdr.ScVal {
  return nativeToScVal(value, { type: 'bytes' });
}

function adapterContract(): Contract {
  const c = getConfig();
  if (!c.adapterAddress) throw new ApiError(500, 'config_error', 'Adapter contract address is not configured.');
  return new Contract(c.adapterAddress);
}

export function buildRegisterMerchantOperation(merchant: string): xdr.Operation {
  return adapterContract().call('register_merchant', addr(merchant));
}

export function buildQuickBorrowOperation(params: {
  user: string;
  collateralAsset: string;
  collateralAmountRaw: bigint;
  borrowAmountRaw: bigint;
}): xdr.Operation {
  return adapterContract().call(
    'quick_borrow',
    addr(params.user),
    addr(params.collateralAsset),
    i128(params.collateralAmountRaw),
    i128(params.borrowAmountRaw),
  );
}

export function buildBorrowAndPayOperation(params: {
  user: string;
  merchant: string;
  amountRaw: bigint;
  orderId: string;
  collateralAsset: string;
  collateralAmountRaw: bigint;
  expiry: number;
  nonce: Buffer;
  signature: Buffer;
}): xdr.Operation {
  return adapterContract().call(
    'borrow_and_pay',
    addr(params.user),
    addr(params.merchant),
    i128(params.amountRaw),
    bytes(Buffer.from(params.orderId, 'utf8')),
    addr(params.collateralAsset),
    i128(params.collateralAmountRaw),
    u64(params.expiry),
    bytes(params.nonce),
    bytes(params.signature),
  );
}

export function buildRepayOperation(params: { user: string; amountRaw: bigint }): xdr.Operation {
  return adapterContract().call('repay', addr(params.user), i128(params.amountRaw));
}

export function buildWithdrawCollateralOperation(params: {
  user: string;
  asset: string;
  amountRaw: bigint;
}): xdr.Operation {
  return adapterContract().call(
    'withdraw_collateral',
    addr(params.user),
    addr(params.asset),
    i128(params.amountRaw),
  );
}

export function buildRepayAndWithdrawOperation(params: {
  user: string;
  repayAmountRaw: bigint;
  asset: string;
  withdrawAmountRaw: bigint;
}): xdr.Operation {
  return adapterContract().call(
    'repay_and_withdraw',
    addr(params.user),
    i128(params.repayAmountRaw),
    addr(params.asset),
    i128(params.withdrawAmountRaw),
  );
}

export function buildUsdcTransferOperation(params: {
  from: string;
  to: string;
  amountRaw: bigint;
}): xdr.Operation {
  const c = getConfig();
  if (!c.usdcAddress) throw new ApiError(500, 'config_error', 'USDC contract address is not configured.');
  return new Contract(c.usdcAddress).call(
    'transfer',
    addr(params.from),
    addr(params.to),
    i128(params.amountRaw),
  );
}

/**
 * Build, simulate and assemble an unsigned Soroban transaction for `wallet`.
 * The wallet remains the transaction source, fee payer and authorizer. The
 * backend never sees a private key and cannot sign or submit this on its own.
 */
export async function prepareOperationTransaction(
  wallet: string,
  operation: xdr.Operation,
): Promise<{ xdr: string; hash: string; fee: string; networkPassphrase: string }> {
  const c = getConfig();
  const server = getRpcServer();

  let account;
  try {
    account = await server.getAccount(wallet);
  } catch {
    throw new ApiError(
      400,
      'wallet_not_funded',
      c.isTestnet
        ? 'This wallet is not active on testnet yet. Fund it with Friendbot first.'
        : 'This Stellar account is not active yet.',
    );
  }

  const built = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: c.networkPassphrase,
  })
    .addOperation(operation)
    .setTimeout(TX_TIMEOUT_SECONDS)
    .build();

  try {
    const prepared = await server.prepareTransaction(built);
    return {
      xdr: prepared.toXDR(),
      hash: Buffer.from(prepared.hash()).toString('hex'),
      fee: prepared.fee,
      networkPassphrase: c.networkPassphrase,
    };
  } catch (err) {
    throw translateSimulationError(err);
  }
}

export function translateSimulationError(err: unknown): ApiError {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : JSON.stringify(err);
  const message = raw || 'Transaction simulation failed';

  const contractError = message.match(/Error\(Contract, #(\d+)\)/);
  const code = contractError ? Number(contractError[1]) : null;
  const known: Record<number, string> = {
    1: 'The adapter is not initialized for this operation.',
    2: 'Amount must be greater than zero.',
    3: 'This merchant is not registered with COLXPND.',
    4: 'This payment authorization has expired. Refresh the checkout to get a new quote.',
    6: 'This order reference has already been settled on-chain.',
    7: 'COLXPND operations are temporarily paused.',
    8: 'Invalid order reference.',
    9: 'Invalid payment expiry.',
    10: 'Token transfer failed. Check your USDC balance and trustline.',
    1200: 'Blend rejected the request as invalid.',
    1204: 'The Blend pool is not currently allowing this action.',
    1205: 'This would leave your Blend position below the required health factor. Add collateral or borrow a smaller amount.',
    1206: 'The Blend pool is currently paused for borrowing.',
    1207: 'This amount exceeds the pool liquidity or utilization limit. Try a smaller amount.',
    1208: 'You have reached the maximum number of Blend positions for this account.',
    1210: 'The pool oracle price is stale. Try again shortly.',
    1212: 'This account has an active liquidation auction and cannot submit this request.',
  };
  if (code !== null && known[code]) {
    return new ApiError(422, 'simulation_failed', known[code], { contractError: code });
  }
  if (/InvalidSignature|ed25519|crypto/i.test(message)) {
    return new ApiError(422, 'simulation_failed', 'The payment authorization signature is invalid.', {
      detail: message,
    });
  }
  if (/trustline|BalanceError|balance/i.test(message)) {
    return new ApiError(422, 'simulation_failed', 'Token transfer failed. Check your balance and trustline.', {
      detail: message,
    });
  }
  return new ApiError(422, 'simulation_failed', 'The transaction could not be simulated on Stellar. Check the details and try again.', {
    detail: message,
  });
}

/** Helper used when an error happens after simulation, during real execution. */
export function translateExecutionError(message: string): string {
  try {
    return translateSimulationError(new Error(message)).message;
  } catch {
    return message;
  }
}

export function signerKeypairFromSecret(secret: string): Keypair {
  return Keypair.fromSecret(secret);
}
