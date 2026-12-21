'use client';

import { Colxpnd, ColxpndApiError, type PositionOverview, type TransactionResult } from '@colxpnd/sdk';

export const colxpnd = new Colxpnd({});

export function getErrorMessage(err: unknown): string {
  if (err instanceof ColxpndApiError) {
    const detail = err.details as { issues?: Array<{ message?: string }> } | undefined;
    if (err.code === 'validation_error' && detail?.issues?.length) {
      return detail.issues.map((i) => i.message).filter(Boolean).join(' ') || err.message;
    }
    return err.message;
  }
  if (err instanceof Error) return err.message;
  return 'Something went wrong. Please try again.';
}

export async function signSubmitAndWait(params: {
  xdr: string;
  networkPassphrase?: string;
  signTransaction: (xdr: string, networkPassphrase?: string) => Promise<string>;
  onHash?: (hash: string) => void;
}): Promise<TransactionResult> {
  const signedXdr = await params.signTransaction(params.xdr, params.networkPassphrase);
  let result = await colxpnd.transactions.submit(signedXdr);
  params.onHash?.(result.transaction.hash);
  if (result.transaction.status === 'submitted') {
    result = await colxpnd.transactions.waitForTransaction(result.transaction.hash);
  }
  return result;
}

export function kindLabel(kind: string): string {
  switch (kind) {
    case 'quick_borrow':
      return 'Quick Borrow';
    case 'borrow_and_pay':
      return 'Borrow & Pay';
    case 'repay':
      return 'Repayment';
    case 'withdraw_collateral':
      return 'Withdraw collateral';
    case 'repay_and_withdraw':
      return 'Repay & withdraw';
    case 'usdc_transfer':
      return 'USDC payment';
    case 'trustline':
      return 'USDC trustline';
    default:
      return kind || 'Transaction';
  }
}

export { ColxpndApiError };
export type { PositionOverview, TransactionResult };
