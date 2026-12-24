import { getConfig } from '@/lib/config';
import { ApiError } from '@/lib/errors';
import { buildRegisterMerchantOperation, prepareOperationTransaction } from '@/lib/stellar/adapter';
import { parseSignedTransaction, parseActionFromTransaction } from '@/lib/stellar/tx';
import { getMerchantByWallet, developerMerchantView, listMerchantKeyEvents } from './merchants';
import { processSignedTransaction } from './transactions';

export interface PreparedMerchantRegistration {
  xdr: string;
  hash: string;
  fee: string;
  networkPassphrase: string;
  adapterAddress: string;
}

export async function prepareMerchantRegistration(walletAddress: string): Promise<PreparedMerchantRegistration> {
  const merchant = getMerchantByWallet(walletAddress);
  if (!merchant) {
    throw new ApiError(404, 'merchant_not_created', 'Create your merchant account before registering on-chain.');
  }
  const prepared = await prepareOperationTransaction(
    walletAddress,
    buildRegisterMerchantOperation(walletAddress),
  );
  return {
    xdr: prepared.xdr,
    hash: prepared.hash,
    fee: prepared.fee,
    networkPassphrase: prepared.networkPassphrase,
    adapterAddress: getConfig().adapterAddress,
  };
}

export async function submitMerchantRegistration(walletAddress: string, signedXdr: string) {
  const merchant = getMerchantByWallet(walletAddress);
  if (!merchant) {
    throw new ApiError(404, 'merchant_not_created', 'Create your merchant account before registering on-chain.');
  }
  const tx = parseSignedTransaction(signedXdr);
  const parsed = parseActionFromTransaction(tx);
  if (!parsed || parsed.kind !== 'register_merchant' || parsed.wallet !== walletAddress) {
    throw new ApiError(
      422,
      'invalid_registration_transaction',
      'This transaction is not a register_merchant call for the signed-in wallet.',
    );
  }
  if (tx.source !== walletAddress) {
    throw new ApiError(
      422,
      'invalid_registration_transaction',
      'The merchant wallet must be the transaction source and authorizer.',
    );
  }
  const applied = await processSignedTransaction(signedXdr);
  if (applied.transaction.status !== 'success') {
    throw new ApiError(
      422,
      'registration_not_verified',
      applied.transaction.error || 'The merchant registration transaction was not verified on-chain.',
      { transaction: applied.transaction },
    );
  }
  const updated = getMerchantByWallet(walletAddress)!;
  return {
    transaction: applied.transaction,
    merchant: developerMerchantView(updated),
    keyEvents: listMerchantKeyEvents(updated.id),
  };
}
