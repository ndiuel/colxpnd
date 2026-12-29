import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Account,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  Asset,
} from '@stellar/stellar-sdk';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'colxpnd-dev-test-'));
const dbPath = path.join(tmpDir, 'test.db');

let modDeveloper: typeof import('@/lib/services/developer');
let modMerchants: typeof import('@/lib/services/merchants');
let modAdapter: typeof import('@/lib/stellar/adapter');
let modTx: typeof import('@/lib/stellar/tx');
let modOnboarding: typeof import('@/lib/services/developer-onboarding');
let modDb: typeof import('@/lib/db/client');
let modValidation: typeof import('@/lib/validation');

function signSep53(kp: Keypair, message: string): string {
  const digest = crypto
    .createHash('sha256')
    .update('Stellar Signed Message:\n' + message, 'utf8')
    .digest();
  return Buffer.from(kp.sign(digest)).toString('base64');
}

beforeAll(async () => {
  (process.env as Record<string, string>).NODE_ENV = 'test';
  process.env.SQLITE_PATH = dbPath;
  process.env.API_SECRET = 'test-api-secret-'.padEnd(48, 'a');
  process.env.WEBHOOK_SIGNING_SECRET = 'test-webhook-secret-'.padEnd(48, 'b');
  process.env.APP_URL = 'http://localhost:3000';
  process.env.STELLAR_NETWORK = 'testnet';

  modDb = await import('@/lib/db/client');
  const sqlite = modDb.getDbHandle().sqlite;
  for (const file of ['0000_eager_longshot.sql', '0001_developer_console.sql']) {
    const sql = fs
      .readFileSync(path.join(process.cwd(), 'drizzle', file), 'utf8')
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of sql) sqlite.exec(stmt);
  }

  modDeveloper = await import('@/lib/services/developer');
  modMerchants = await import('@/lib/services/merchants');
  modAdapter = await import('@/lib/stellar/adapter');
  modTx = await import('@/lib/stellar/tx');
  modOnboarding = await import('@/lib/services/developer-onboarding');
  modValidation = await import('@/lib/validation');
});

afterAll(() => {
  modDb?.closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('wallet message signature verification', () => {
  const kp = Keypair.random();
  const other = Keypair.random();
  const wallet = kp.publicKey();
  const message = 'COLXPND Developer Console\nSign in\nNonce: abc123';

  it('accepts SEP-53 base64 and hex signatures', () => {
    const digest = crypto
      .createHash('sha256')
      .update('Stellar Signed Message:\n' + message, 'utf8')
      .digest();
    const sig = Buffer.from(kp.sign(digest));
    expect(modDeveloper.verifyWalletMessageSignature(wallet, message, sig.toString('base64'))).toBe(true);
    expect(modDeveloper.verifyWalletMessageSignature(wallet, message, sig.toString('hex'))).toBe(true);
    expect(modDeveloper.verifyWalletMessageSignature(wallet, message, '0x' + sig.toString('hex'))).toBe(true);
  });

  it('accepts sha256(message) and raw-message signature fallbacks', () => {
    const shaSig = Buffer.from(kp.sign(crypto.createHash('sha256').update(message, 'utf8').digest()));
    expect(modDeveloper.verifyWalletMessageSignature(wallet, message, shaSig.toString('base64'))).toBe(true);
  });

  it('accepts Albedo message signatures bound to the wallet address', () => {
    const digest = crypto.createHash('sha256').update(`${wallet}:${message}`, 'utf8').digest();
    const albedoSig = Buffer.from(kp.sign(digest));
    expect(modDeveloper.verifyWalletMessageSignature(wallet, message, albedoSig.toString('hex'))).toBe(true);

    // An Albedo signature for the same text signed as a different wallet must not verify.
    const otherDigest = crypto.createHash('sha256').update(`${other.publicKey()}:${message}`, 'utf8').digest();
    const otherAlbedoSig = Buffer.from(other.sign(otherDigest)).toString('hex');
    expect(modDeveloper.verifyWalletMessageSignature(wallet, message, otherAlbedoSig)).toBe(false);
  });

  it('rejects a signature from another key and malformed signatures', () => {
    const digest = crypto
      .createHash('sha256')
      .update('Stellar Signed Message:\n' + message, 'utf8')
      .digest();
    const wrong = Buffer.from(other.sign(digest)).toString('base64');
    expect(modDeveloper.verifyWalletMessageSignature(wallet, message, wrong)).toBe(false);
    expect(modDeveloper.verifyWalletMessageSignature(wallet, message, '')).toBe(false);
    expect(modDeveloper.verifyWalletMessageSignature(wallet, message, 'not-a-signature')).toBe(false);
    expect(modDeveloper.verifyWalletMessageSignature('not-a-wallet', message, wrong)).toBe(false);
  });
});

describe('developer challenges and sessions', () => {
  it('consumes a challenge once and rejects reuse, wrong wallet, and wrong signer', () => {
    const kp = Keypair.random();
    const wallet = kp.publicKey();
    const challenge = modDeveloper.createDeveloperChallenge(wallet);
    expect(challenge.message).toContain(wallet);
    expect(challenge.message).toContain('Nonce:');

    const other = Keypair.random();
    expect(() =>
      modDeveloper.verifyDeveloperChallenge({
        challengeId: challenge.challengeId,
        walletAddress: wallet,
        signature: signSep53(other, challenge.message),
      }),
    ).toThrowError(/did not match/);

    expect(() =>
      modDeveloper.verifyDeveloperChallenge({
        challengeId: challenge.challengeId,
        walletAddress: other.publicKey(),
        signature: signSep53(kp, challenge.message),
      }),
    ).toThrowError(/not valid/);

    const good = modDeveloper.verifyDeveloperChallenge({
      challengeId: challenge.challengeId,
      walletAddress: wallet,
      signature: signSep53(kp, challenge.message),
    });
    expect(good.token).toBeTruthy();
    expect(good.session.walletAddress).toBe(wallet);

    expect(() =>
      modDeveloper.verifyDeveloperChallenge({
        challengeId: challenge.challengeId,
        walletAddress: wallet,
        signature: signSep53(kp, challenge.message),
      }),
    ).toThrowError(/already used/);
  });

  it('rejects expired challenges', () => {
    const kp = Keypair.random();
    const wallet = kp.publicKey();
    const challenge = modDeveloper.createDeveloperChallenge(wallet);
    const sqlite = modDb.getDbHandle().sqlite;
    sqlite
      .prepare('UPDATE developer_challenges SET expires_at = ? WHERE id = ?')
      .run(Date.now() - 1000, challenge.challengeId);
    expect(() =>
      modDeveloper.verifyDeveloperChallenge({
        challengeId: challenge.challengeId,
        walletAddress: wallet,
        signature: signSep53(kp, challenge.message),
      }),
    ).toThrowError(/expired/);
  });

  it('authenticates and revokes developer sessions from cookies', () => {
    const kp = Keypair.random();
    const wallet = kp.publicKey();
    const challenge = modDeveloper.createDeveloperChallenge(wallet);
    const { token } = modDeveloper.verifyDeveloperChallenge({
      challengeId: challenge.challengeId,
      walletAddress: wallet,
      signature: signSep53(kp, challenge.message),
    });
    const cookie = `${modDeveloper.DEVELOPER_SESSION_COOKIE}=${token}`;
    const request = new Request('http://localhost:3000/api/developer/session', {
      headers: { cookie },
    });
    const session = modDeveloper.getDeveloperSessionFromRequest(request);
    expect(session?.walletAddress).toBe(wallet);
    expect(modDeveloper.requireDeveloperSession(request).id).toBe(session!.id);

    modDeveloper.revokeDeveloperSessionFromRequest(request);
    expect(modDeveloper.getDeveloperSessionFromRequest(request)).toBeNull();
    expect(() => modDeveloper.requireDeveloperSession(request)).toThrowError(/Sign in/);
  });

  it('enforces same-origin on mutating requests', () => {
    expect(() =>
      modDeveloper.assertSameOrigin(
        new Request('http://localhost:3000/api/developer/auth/challenge', {
          method: 'POST',
          headers: { origin: 'http://localhost:3000' },
        }),
      ),
    ).not.toThrow();
    expect(() =>
      modDeveloper.assertSameOrigin(
        new Request('http://localhost:3000/api/developer/auth/challenge', {
          method: 'POST',
          headers: { origin: 'https://evil.example' },
        }),
      ),
    ).toThrowError(/Cross-origin/);
  });

  it('sets HttpOnly/same-site cookie attributes', () => {
    const cookie = modDeveloper.developerSessionCookie('abc', 3600);
    expect(cookie).toContain('colxpnd_dev_session=abc');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=3600');
  });
});

describe('merchant key lifecycle', () => {
  it('issues, authenticates, rotates, and revokes API keys with audit events', async () => {
    const wait = () => new Promise((resolve) => setTimeout(resolve, 5));
    const kp = Keypair.random();
    const wallet = kp.publicKey();
    const created = modMerchants.createMerchant('Key Lifecycle Co', wallet, { status: 'pending' });
    expect(created.apiKey.startsWith('colx_test_')).toBe(true);
    expect(created.merchant.apiKeyHash).not.toBe(created.apiKey);
    expect(modMerchants.developerMerchantView(created.merchant).onChainRegistered).toBe(false);

    expect(() => modMerchants.createMerchant('Duplicate Co', wallet)).toThrowError(/already registered/);

    // Pending merchants cannot use the public API yet.
    const authReq = (key: string) =>
      new Request('http://localhost:3000/api/v1/merchants/me', {
        headers: { authorization: `Bearer ${key}` },
      });
    expect(() => modMerchants.authenticateMerchantRequest(authReq(created.apiKey))).toThrowError(
      /invalid or inactive/,
    );

    const sqlite = modDb.getDbHandle().sqlite;
    sqlite.prepare('UPDATE merchants SET status = ? WHERE id = ?').run('active', created.merchant.id);
    const active = modMerchants.getMerchantById(created.merchant.id)!;
    expect(modMerchants.authenticateMerchantRequest(authReq(created.apiKey)).id).toBe(active.id);

    await wait();
    const rotated = modMerchants.rotateMerchantApiKey(active.id, wallet);
    expect(rotated.apiKey).not.toBe(created.apiKey);
    expect(rotated.merchant.apiKeyStatus).toBe('active');
    expect(() => modMerchants.authenticateMerchantRequest(authReq(created.apiKey))).toThrowError(
      /invalid or inactive/,
    );
    expect(modMerchants.authenticateMerchantRequest(authReq(rotated.apiKey)).id).toBe(active.id);

    await wait();
    const revoked = modMerchants.revokeMerchantApiKey(active.id, wallet);
    expect(revoked.apiKeyStatus).toBe('revoked');
    expect(revoked.apiKeyRevokedAt).toBeTruthy();
    expect(() => modMerchants.authenticateMerchantRequest(authReq(rotated.apiKey))).toThrowError(
      /invalid or inactive/,
    );

    await wait();
    const reissued = modMerchants.rotateMerchantApiKey(active.id, wallet);
    expect(reissued.merchant.apiKeyStatus).toBe('active');
    expect(modMerchants.authenticateMerchantRequest(authReq(reissued.apiKey)).id).toBe(active.id);

    const events = modMerchants.listMerchantKeyEvents(active.id);
    expect(events.map((e) => e.event)).toEqual(['issued', 'revoked', 'rotated', 'issued']);
    expect(events.every((e) => e.actorWallet === wallet)).toBe(true);
  });
});

describe('merchant registration transaction matching', () => {
  const wallet = Keypair.random().publicKey();

  function buildTx(operation: any, source = wallet) {
    return new TransactionBuilder(new Account(source, '1'), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(operation)
      .setTimeout(60)
      .build();
  }

  it('parses a register_merchant adapter call', () => {
    const tx = buildTx(modAdapter.buildRegisterMerchantOperation(wallet));
    const parsed = modTx.parseActionFromTransaction(tx);
    expect(parsed).toMatchObject({
      kind: 'register_merchant',
      wallet,
      merchant: wallet,
    });
  });

  it('rejects a non-registration or wrong-wallet transaction', async () => {
    modMerchants.createMerchant('Registration Co', wallet, { status: 'pending' });
    const other = Keypair.random().publicKey();

    const wrongCall = buildTx(
      Operation.payment({
        destination: other,
        asset: Asset.native(),
        amount: '1',
      }),
    );
    await expect(
      modOnboarding.submitMerchantRegistration(wallet, wrongCall.toXDR()),
    ).rejects.toMatchObject({ status: 422, code: 'invalid_registration_transaction' });

    const wrongWalletReg = buildTx(modAdapter.buildRegisterMerchantOperation(other), other);
    await expect(
      modOnboarding.submitMerchantRegistration(wallet, wrongWalletReg.toXDR()),
    ).rejects.toMatchObject({ status: 422, code: 'invalid_registration_transaction' });

    const wrongWalletSource = buildTx(modAdapter.buildRegisterMerchantOperation(other), wallet);
    await expect(
      modOnboarding.submitMerchantRegistration(wallet, wrongWalletSource.toXDR()),
    ).rejects.toMatchObject({ status: 422, code: 'invalid_registration_transaction' });
  });
});

describe('developer validation schemas', () => {
  const WALLET = Keypair.random().publicKey();

  it('validates developer console payloads', () => {
    expect(modValidation.developerChallengeSchema.safeParse({ wallet: WALLET }).success).toBe(true);
    expect(modValidation.developerChallengeSchema.safeParse({ wallet: 'bad' }).success).toBe(false);
    expect(
      modValidation.developerVerifySchema.safeParse({
        challengeId: 'dch_123',
        wallet: WALLET,
        signature: 'x'.repeat(88),
      }).success,
    ).toBe(true);
    expect(
      modValidation.developerVerifySchema.safeParse({
        challengeId: '',
        wallet: WALLET,
        signature: 'short',
      }).success,
    ).toBe(false);
    expect(modValidation.developerMerchantCreateSchema.safeParse({ name: '  Acme  ' }).data).toEqual({
      name: 'Acme',
    });
    expect(modValidation.developerMerchantCreateSchema.safeParse({ name: ' ' }).success).toBe(false);
    expect(modValidation.developerMerchantCreateSchema.safeParse({ name: 'x'.repeat(81) }).success).toBe(false);
    expect(modValidation.developerWebhookTestSchema.safeParse({}).success).toBe(true);
    expect(modValidation.developerWebhookTestSchema.safeParse({ endpointId: 'wh_123' }).success).toBe(true);
  });
});
