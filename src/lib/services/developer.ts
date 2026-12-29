import crypto from 'node:crypto';
import { Keypair } from '@stellar/stellar-sdk';
import { and, eq, isNull } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db/client';
import {
  developerChallenges,
  developerSessions,
  type DeveloperSession,
  type Merchant,
} from '@/lib/db/schema';
import { ApiError } from '@/lib/errors';
import { isValidAccountAddress } from '@/lib/stellar/network';
import { getMerchantByWallet, developerMerchantView, listMerchantKeyEvents } from './merchants';

export const DEVELOPER_SESSION_COOKIE = 'colxpnd_dev_session';
export const DEVELOPER_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const DEVELOPER_CHALLENGE_TTL_MS = 5 * 60 * 1000;
const SEP53_PREFIX = 'Stellar Signed Message:\n';

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function parseCookies(header: string | null): Record<string, string> {
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

export function developerSessionCookie(token: string, maxAgeSeconds: number): string {
  const c = getConfig();
  const secure = c.nodeEnv === 'production' || c.appUrl.startsWith('https://');
  const parts = [
    `${DEVELOPER_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

/** Reject cross-origin state-changing console requests (defense in depth on top of SameSite cookies). */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get('origin');
  if (!origin) return;
  let allowed: string[] = [];
  try {
    allowed.push(new URL(request.url).origin);
  } catch {
    // ignore malformed request URL
  }
  try {
    allowed.push(new URL(getConfig().appUrl).origin);
  } catch {
    // ignore malformed APP_URL
  }
  if (!allowed.includes(origin)) {
    throw new ApiError(403, 'invalid_origin', 'Cross-origin developer console requests are not allowed.');
  }
}

export function createDeveloperChallenge(walletAddress: string): {
  challengeId: string;
  walletAddress: string;
  message: string;
  expiresAt: number;
  networkPassphrase: string;
} {
  if (!isValidAccountAddress(walletAddress)) {
    throw new ApiError(400, 'invalid_wallet', 'Connect a valid Stellar G... wallet address.');
  }
  const now = Date.now();
  const expiresAt = now + DEVELOPER_CHALLENGE_TTL_MS;
  const challengeId = `dch_${crypto.randomBytes(12).toString('hex')}`;
  const nonce = crypto.randomBytes(24).toString('hex');
  let domain = getConfig().appUrl.replace(/\/+$/, '');
  try {
    domain = new URL(getConfig().appUrl).host;
  } catch {
    // keep configured string
  }
  const message = [
    'COLXPND Developer Console',
    'Sign in to manage your merchant account.',
    '',
    `Domain: ${domain}`,
    `Wallet: ${walletAddress}`,
    `Nonce: ${nonce}`,
    `Issued At: ${new Date(now).toISOString()}`,
    `Expiration Time: ${new Date(expiresAt).toISOString()}`,
  ].join('\n');

  getDb()
    .insert(developerChallenges)
    .values({
      id: challengeId,
      walletAddress,
      message,
      expiresAt,
      usedAt: null,
      createdAt: now,
    })
    .run();

  return {
    challengeId,
    walletAddress,
    message,
    expiresAt,
    networkPassphrase: getConfig().networkPassphrase,
  };
}

function decodeSignature(raw: string): Buffer {
  const value = String(raw ?? '').trim();
  if (/^0x[0-9a-fA-F]{128}$/.test(value)) return Buffer.from(value.slice(2), 'hex');
  if (/^[0-9a-fA-F]{128}$/.test(value)) return Buffer.from(value, 'hex');
  const compact = value.replace(/\s+/g, '');
  if (compact) {
    const decoded = Buffer.from(compact, 'base64');
    if (decoded.length === 64) return decoded;
  }
  throw new ApiError(400, 'invalid_signature', 'Wallet returned an invalid signature. Try signing in again.');
}

/**
 * Wallets following SEP-53 sign SHA-256("Stellar Signed Message:\n" + message).
 * Albedo signs SHA-256(pubkey + ":" + message). We also accept a raw-message or
 * SHA-256(message) signature for wallets that expose a lower-level signMessage
 * primitive. Only our stored, single-use challenge message is ever accepted.
 */
export function verifyWalletMessageSignature(walletAddress: string, message: string, rawSignature: string): boolean {
  let keypair: Keypair;
  try {
    keypair = Keypair.fromPublicKey(walletAddress);
  } catch {
    return false;
  }
  let signature: Buffer;
  try {
    signature = decodeSignature(rawSignature);
  } catch {
    return false;
  }
  const digest = crypto.createHash('sha256');
  digest.update(SEP53_PREFIX, 'utf8');
  digest.update(message, 'utf8');
  const candidates = [
    digest.digest(),
    crypto.createHash('sha256').update(`${walletAddress}:${message}`, 'utf8').digest(),
    Buffer.from(message, 'utf8'),
    crypto.createHash('sha256').update(message, 'utf8').digest(),
  ];
  for (const candidate of candidates) {
    try {
      if (keypair.verify(candidate, signature)) return true;
    } catch {
      // try next candidate
    }
  }
  return false;
}

export function verifyDeveloperChallenge(input: {
  challengeId: string;
  walletAddress: string;
  signature: string;
}): { token: string; session: DeveloperSession } {
  if (!isValidAccountAddress(input.walletAddress)) {
    throw new ApiError(400, 'invalid_wallet', 'Wallet address is invalid.');
  }
  const db = getDb();
  const now = Date.now();
  const challenge = db
    .select()
    .from(developerChallenges)
    .where(eq(developerChallenges.id, input.challengeId))
    .get();
  if (!challenge || challenge.walletAddress !== input.walletAddress) {
    throw new ApiError(400, 'invalid_challenge', 'This sign-in challenge is not valid. Request a new one.');
  }
  if (challenge.usedAt !== null) {
    throw new ApiError(400, 'challenge_used', 'This sign-in challenge was already used. Request a new one.');
  }
  if (challenge.expiresAt <= now) {
    throw new ApiError(400, 'challenge_expired', 'This sign-in challenge has expired. Request a new one.');
  }
  if (!verifyWalletMessageSignature(input.walletAddress, challenge.message, input.signature)) {
    throw new ApiError(401, 'invalid_signature', 'Wallet signature did not match the sign-in challenge.');
  }
  const consumed = db
    .update(developerChallenges)
    .set({ usedAt: now })
    .where(and(eq(developerChallenges.id, challenge.id), isNull(developerChallenges.usedAt)))
    .run();
  if (consumed.changes !== 1) {
    throw new ApiError(400, 'challenge_used', 'This sign-in challenge was already used. Request a new one.');
  }

  const token = crypto.randomBytes(32).toString('base64url');
  const session: DeveloperSession = {
    id: sha256Hex(token),
    walletAddress: input.walletAddress,
    expiresAt: now + DEVELOPER_SESSION_TTL_MS,
    createdAt: now,
    lastSeenAt: now,
    revokedAt: null,
  };
  db.insert(developerSessions).values(session).run();
  return { token, session };
}

export function getDeveloperSessionFromRequest(request: Request): DeveloperSession | null {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[DEVELOPER_SESSION_COOKIE];
  if (!token || token.length > 200) return null;
  const db = getDb();
  const now = Date.now();
  const session = db
    .select()
    .from(developerSessions)
    .where(eq(developerSessions.id, sha256Hex(token)))
    .get();
  if (!session) return null;
  if (session.revokedAt !== null || session.expiresAt <= now) return null;
  if (now - session.lastSeenAt > 60_000) {
    db.update(developerSessions)
      .set({ lastSeenAt: now })
      .where(eq(developerSessions.id, session.id))
      .run();
    session.lastSeenAt = now;
  }
  return session;
}

export function requireDeveloperSession(request: Request): DeveloperSession {
  const session = getDeveloperSessionFromRequest(request);
  if (!session) {
    throw new ApiError(401, 'developer_auth_required', 'Sign in with your merchant wallet in the developer console.');
  }
  return session;
}

export function revokeDeveloperSessionFromRequest(request: Request): void {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[DEVELOPER_SESSION_COOKIE];
  if (!token) return;
  getDb()
    .update(developerSessions)
    .set({ revokedAt: Date.now() })
    .where(eq(developerSessions.id, sha256Hex(token)))
    .run();
}

export function requireSessionMerchant(session: DeveloperSession): Merchant {
  const merchant = getMerchantByWallet(session.walletAddress);
  if (!merchant) {
    throw new ApiError(404, 'merchant_not_created', 'Create your merchant account to continue.');
  }
  return merchant;
}

export function developerNetworkInfo() {
  const c = getConfig();
  return {
    network: c.network,
    isTestnet: c.isTestnet,
    explorerBaseUrl: c.explorerBaseUrl,
    adapterAddress: c.adapterAddress,
  };
}

export function developerSessionView(session: DeveloperSession) {
  const merchant = getMerchantByWallet(session.walletAddress);
  return {
    authenticated: true,
    walletAddress: session.walletAddress,
    expiresAt: session.expiresAt,
    merchant: merchant ? developerMerchantView(merchant) : null,
    keyEvents: merchant ? listMerchantKeyEvents(merchant.id) : [],
    network: developerNetworkInfo(),
  };
}
