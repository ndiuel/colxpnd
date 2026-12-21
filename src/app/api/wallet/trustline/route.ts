import { FeeBumpTransaction, TransactionBuilder } from '@stellar/stellar-sdk';
import { z } from 'zod';
import { apiHandler } from '@/lib/api';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db/client';
import { transactions } from '@/lib/db/schema';
import { ApiError } from '@/lib/errors';
import { rateLimit } from '@/lib/rate-limit';
import { getHorizonServer } from '@/lib/stellar/network';
import { parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ signedXdr: z.string().min(20) });

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'trustline-submit', { limit: 20, windowMs: 60_000 });
  const { signedXdr } = await parseJsonBody(request, bodySchema);
  const c = getConfig();
  let parsed;
  try {
    parsed = TransactionBuilder.fromXDR(signedXdr, c.networkPassphrase);
  } catch {
    throw new ApiError(400, 'invalid_xdr', 'The signed trustline transaction could not be decoded.');
  }
  if (parsed instanceof FeeBumpTransaction) {
    throw new ApiError(400, 'unsupported_transaction', 'Fee-bump transactions are not supported here.');
  }
  if (!parsed.signatures || parsed.signatures.length === 0) {
    throw new ApiError(400, 'unsigned_transaction', 'Sign the trustline transaction before submitting.');
  }
  const ops = parsed.operations as any[];
  if (ops.length !== 1 || ops[0]?.type !== 'changeTrust') {
    throw new ApiError(400, 'unsupported_transaction', 'Only a single USDC trustline operation is accepted here.');
  }
  const asset = ops[0].line;
  const code = typeof asset?.getCode === 'function' ? asset.getCode() : asset?.code;
  const issuer = typeof asset?.getIssuer === 'function' ? asset.getIssuer() : asset?.issuer;
  if (code !== 'USDC' || issuer !== c.usdcIssuer) {
    throw new ApiError(422, 'unsupported_asset', 'The trustline must be for the configured Blend testnet USDC asset.');
  }

  let result;
  try {
    result = await getHorizonServer().submitTransaction(parsed);
  } catch (err: any) {
    const extras = err?.response?.data?.extras;
    const reason =
      extras?.result_codes?.operations?.join(', ') ||
      extras?.result_codes?.transaction ||
      err?.message ||
      'Horizon rejected the trustline transaction.';
    throw new ApiError(422, 'trustline_failed', `Could not add USDC trustline: ${reason}`, {
      resultCodes: extras?.result_codes ?? null,
    });
  }
  const hash = Buffer.from(parsed.hash()).toString('hex');
  try {
    getDb()
      .insert(transactions)
      .values({
        id: `tx_${hash.slice(0, 20)}`,
        hash,
        kind: 'trustline',
        wallet: parsed.source,
        merchantId: null,
        paymentIntentId: null,
        status: 'success',
        ledger:
          typeof (result as unknown as { ledger_attr?: number }).ledger_attr === 'number'
            ? (result as unknown as { ledger_attr?: number }).ledger_attr!
            : null,
        amountRaw: null,
        asset: c.usdcAddress,
        orderRef: null,
        error: null,
        metadata: JSON.stringify({ type: 'usdc_trustline' }),
        createdAt: Date.now(),
        submittedAt: Date.now(),
        verifiedAt: Date.now(),
      })
      .onConflictDoNothing()
      .run();
  } catch {
    // history recording is best-effort; chain submission already succeeded
  }
  return Response.json({ hash, successful: true, explorerUrl: `${c.explorerBaseUrl}/tx/${hash}` });
});
