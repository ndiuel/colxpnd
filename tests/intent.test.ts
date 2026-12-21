import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Keypair, Networks } from '@stellar/stellar-sdk';
import {
  buildIntentMessage,
  computeOrderHash,
  createNonce,
  INTENT_DOMAIN,
  ORDER_DOMAIN,
  signIntentMessage,
  stellarNetworkId,
  verifyIntentSignature,
} from '@/lib/stellar/intent';
import { i128ToBeBytes, u64ToBeBytes } from '@/lib/amount';

const ADAPTER = 'CBUAIQIFL5YHA4YWKY3KHG5PB6EOFTW2UIMQTXVLHYVAFI6YICWQYGRA';
const USER = 'GAQTTFUEU7FNWSTNCCHA7VJ6XEJZR5JMVLG5Z7OGWJP6QEUU3RKACIK5';
const MERCHANT = 'GBG6KJAUXNKOQDTWYNUWOC7RQI24GBE2L2OQVTUGQVS66GQUVQHWND6S';

function baseParams() {
  return {
    adapterAddress: ADAPTER,
    networkId: stellarNetworkId(Networks.TESTNET),
    user: USER,
    merchant: MERCHANT,
    amountRaw: 50_000_000n,
    expiry: 1_800_000_000,
    nonce: Buffer.alloc(32, 0xab),
    orderId: 'ORDER-1001',
  };
}

describe('network id', () => {
  it('is SHA-256 of the network passphrase', () => {
    expect(stellarNetworkId(Networks.TESTNET).toString('hex')).toBe(
      'cee0302d59844d32bdca915c8203dd44b33fbb7edc19051ea37abedf28ecd472',
    );
    expect(stellarNetworkId(Networks.PUBLIC).toString('hex')).not.toBe(
      stellarNetworkId(Networks.TESTNET).toString('hex'),
    );
  });
});

describe('buildIntentMessage', () => {
  it('matches the contract layout byte-for-byte', () => {
    const p = baseParams();
    const expected = Buffer.concat([
      Buffer.from('COLXPND_INTENT_V2|', 'utf8'),
      Buffer.from(p.adapterAddress, 'utf8'),
      Buffer.from('|', 'utf8'),
      p.networkId,
      Buffer.from('|', 'utf8'),
      Buffer.from(p.user, 'utf8'),
      Buffer.from('|', 'utf8'),
      Buffer.from(p.merchant, 'utf8'),
      Buffer.from('|', 'utf8'),
      i128ToBeBytes(p.amountRaw),
      u64ToBeBytes(p.expiry),
      p.nonce,
      Buffer.from('|', 'utf8'),
      Buffer.from(p.orderId, 'utf8'),
    ]);
    const actual = buildIntentMessage(p);
    expect(actual.equals(expected)).toBe(true);
    expect(actual.subarray(0, INTENT_DOMAIN.length).toString('utf8')).toBe(INTENT_DOMAIN);
    // Exact length: domain + adapter + "|" + networkId + "|" + user + "|" + merchant + "|"
    // + i128 + u64 + nonce + "|" + orderId
    expect(actual.length).toBe(
      INTENT_DOMAIN.length + 56 + 1 + 32 + 1 + 56 + 1 + 56 + 1 + 16 + 8 + 32 + 1 + p.orderId.length,
    );
  });

  it('binds adapter, network, user, merchant, amount, expiry, nonce and order id', () => {
    const base = buildIntentMessage(baseParams());
    const variants = [
      { ...baseParams(), adapterAddress: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC' },
      { ...baseParams(), networkId: stellarNetworkId(Networks.PUBLIC) },
      { ...baseParams(), user: 'GBG6KJAUXNKOQDTWYNUWOC7RQI24GBE2L2OQVTUGQVS66GQUVQHWND6S' },
      { ...baseParams(), merchant: 'GAQTTFUEU7FNWSTNCCHA7VJ6XEJZR5JMVLG5Z7OGWJP6QEUU3RKACIK5' },
      { ...baseParams(), amountRaw: 50_000_001n },
      { ...baseParams(), expiry: 1_800_000_001 },
      { ...baseParams(), nonce: Buffer.alloc(32, 0xac) },
      { ...baseParams(), orderId: 'ORDER-1002' },
    ];
    for (const variant of variants) {
      expect(buildIntentMessage(variant).equals(base)).toBe(false);
    }
  });

  it('rejects malformed nonce or network id lengths', () => {
    expect(() => buildIntentMessage({ ...baseParams(), nonce: Buffer.alloc(31) })).toThrow(/nonce/);
    expect(() => buildIntentMessage({ ...baseParams(), networkId: Buffer.alloc(31) })).toThrow(/networkId/);
  });
});

describe('order hash', () => {
  it('matches the contract definition and is merchant-bound', () => {
    const expected = crypto
      .createHash('sha256')
      .update(`${ORDER_DOMAIN}${MERCHANT}|ORDER-1001`, 'utf8')
      .digest();
    expect(computeOrderHash(MERCHANT, 'ORDER-1001').equals(expected)).toBe(true);
    expect(computeOrderHash(USER, 'ORDER-1001').equals(expected)).toBe(false);
    expect(computeOrderHash(MERCHANT, 'ORDER-1002').equals(expected)).toBe(false);
  });
});

describe('intent signatures', () => {
  it('verifies a valid signature and rejects tampering', () => {
    const signer = Keypair.random();
    const p = baseParams();
    const message = buildIntentMessage(p);
    const signature = signIntentMessage(signer, message);
    expect(signature.length).toBe(64);
    expect(verifyIntentSignature(signer.publicKey(), message, signature)).toBe(true);

    const tampered = buildIntentMessage({ ...p, amountRaw: p.amountRaw + 1n });
    expect(verifyIntentSignature(signer.publicKey(), tampered, signature)).toBe(false);
    expect(verifyIntentSignature(Keypair.random().publicKey(), message, signature)).toBe(false);
    expect(verifyIntentSignature('not-a-key', message, signature)).toBe(false);
  });

  it('creates distinct 32-byte nonces', () => {
    const a = createNonce();
    const b = createNonce();
    expect(a.length).toBe(32);
    expect(a.equals(b)).toBe(false);
  });
});
