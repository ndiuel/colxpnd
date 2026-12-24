import { z } from 'zod';
import { ApiError } from '@/lib/errors';

export const walletSchema = z.string().regex(/^G[A-Z2-7]{55}$/, 'Enter a valid Stellar wallet address (G...).');

export const quoteRequestSchema = z.object({
  wallet: walletSchema,
  collateralAsset: z.string().regex(/^C[A-Z2-7]{55}$/, 'Invalid collateral asset contract address.'),
  collateralAmount: z.string().or(z.number()).transform(String).default('0'),
  borrowAmount: z.string().or(z.number()).transform(String),
});

export const borrowPrepareSchema = z.object({
  quoteId: z.string().min(3).max(80),
});

export const repayPrepareSchema = z.object({
  wallet: walletSchema,
  amount: z.string().or(z.number()).transform(String).optional(),
  repayFull: z.boolean().optional().default(false),
  withdrawAsset: z.string().regex(/^C[A-Z2-7]{55}$/).optional(),
  withdrawAmount: z.string().or(z.number()).transform(String).optional(),
});

export const repayQuoteSchema = z.object({
  wallet: walletSchema,
  amount: z.string().or(z.number()).transform(String).optional(),
  repayFull: z.boolean().optional().default(false),
});

export const withdrawPrepareSchema = z.object({
  wallet: walletSchema,
  asset: z.string().regex(/^C[A-Z2-7]{55}$/),
  amount: z.string().or(z.number()).transform(String),
});

export const createPaymentSchema = z.object({
  amount: z.string().or(z.number()).transform(String),
  currency: z.string().default('USDC'),
  orderId: z.string().min(1).max(64).regex(/^[A-Za-z0-9._:-]+$/, 'orderId may contain letters, numbers, . _ : -'),
  customerWallet: walletSchema.optional(),
  description: z.string().max(200).optional(),
  expiresInSeconds: z.number().int().min(60).max(3600).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const preparePaymentSchema = z.object({
  wallet: walletSchema,
  method: z.enum(['colxpnd', 'usdc']).default('colxpnd'),
  collateralAsset: z.string().regex(/^C[A-Z2-7]{55}$/).optional(),
  collateralAmount: z.string().or(z.number()).transform(String).optional(),
});

export const submitTransactionSchema = z.object({
  signedXdr: z.string().min(20),
});

export const createWebhookSchema = z.object({
  url: z.string().url().max(500),
  description: z.string().max(200).optional(),
  secret: z.string().min(16).max(128).optional(),
});

export const developerChallengeSchema = z.object({
  wallet: walletSchema,
});

export const developerVerifySchema = z.object({
  challengeId: z.string().min(3).max(100),
  wallet: walletSchema,
  signature: z.string().min(20).max(2000),
});

export const developerMerchantCreateSchema = z.object({
  name: z.string().trim().min(2, 'Merchant name must be at least 2 characters.').max(80),
});

export const developerWebhookTestSchema = z.object({
  endpointId: z.string().min(3).max(80).optional(),
});

const MAX_JSON_BODY_BYTES = 1_000_000;

export async function parseJsonBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BODY_BYTES) {
    throw new ApiError(413, 'payload_too_large', 'Request body is too large.');
  }
  let text: string;
  try {
    text = await request.text();
  } catch {
    throw new ApiError(400, 'invalid_json', 'Request body must be valid JSON.');
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_JSON_BODY_BYTES) {
    throw new ApiError(413, 'payload_too_large', 'Request body is too large.');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ApiError(400, 'invalid_json', 'Request body must be valid JSON.');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(400, 'validation_error', 'Request validation failed.', {
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }
  return parsed.data;
}
