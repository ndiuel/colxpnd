import { Asset, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { apiHandler } from '@/lib/api';
import { getConfig } from '@/lib/config';
import { ApiError } from '@/lib/errors';
import { rateLimit } from '@/lib/rate-limit';
import { usdcAssetFromConfig } from '@/lib/stellar/blend';
import { getHorizonServer, isValidAccountAddress } from '@/lib/stellar/network';
import { z } from 'zod';
import { parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ wallet: z.string() });

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'trustline-prepare', { limit: 30, windowMs: 60_000 });
  const { wallet } = await parseJsonBody(request, bodySchema);
  if (!isValidAccountAddress(wallet)) throw new ApiError(400, 'invalid_wallet', 'Connect a valid Stellar wallet.');
  const c = getConfig();
  if (!c.usdcIssuer) throw new ApiError(500, 'config_error', 'USDC issuer is not configured.');
  const usdc = usdcAssetFromConfig();

  let account;
  try {
    account = await getHorizonServer().loadAccount(wallet);
  } catch {
    throw new ApiError(
      400,
      'wallet_not_funded',
      c.isTestnet ? 'Fund this testnet wallet with Friendbot before adding a trustline.' : 'This account is not active yet.',
    );
  }
  const hasTrustline = account.balances.some(
    (b) =>
      b.asset_type !== 'native' &&
      b.asset_type !== 'liquidity_pool_shares' &&
      'asset_code' in b &&
      b.asset_code === 'USDC' &&
      b.asset_issuer === c.usdcIssuer,
  );
  if (hasTrustline) {
    return Response.json({ alreadyHasTrustline: true, xdr: null, hash: null });
  }
  const tx = new TransactionBuilder(account, { fee: '100000', networkPassphrase: c.networkPassphrase })
    .addOperation(Operation.changeTrust({ asset: new Asset('USDC', c.usdcIssuer) }))
    .setTimeout(180)
    .build();
  return Response.json({
    alreadyHasTrustline: false,
    xdr: tx.toXDR(),
    hash: Buffer.from(tx.hash()).toString('hex'),
    networkPassphrase: c.networkPassphrase,
    asset: { code: 'USDC', issuer: c.usdcIssuer, contract: c.usdcAddress },
  });
});
