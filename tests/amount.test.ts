import { describe, expect, it } from 'vitest';
import { formatUnits, i128ToBeBytes, parseUnits, u64ToBeBytes } from '@/lib/amount';

describe('parseUnits', () => {
  it('parses decimal strings into base units', () => {
    expect(parseUnits('12.5', 7)).toBe(125_000_000n);
    expect(parseUnits('0', 7)).toBe(0n);
    expect(parseUnits('0.0000001', 7)).toBe(1n);
    expect(parseUnits(' 3.25 ', 2)).toBe(325n);
  });

  it('rejects malformed, negative, or exponent amounts', () => {
    for (const value of ['', '-1', '+1', '1e5', 'abc', '1.2.3', '.5', '5.']) {
      expect(() => parseUnits(value, 7)).toThrow();
    }
  });

  it('rejects too many decimal places', () => {
    expect(() => parseUnits('1.12345678', 7)).toThrow(/decimal places/);
  });

  it('bounds input length and i128 range', () => {
    expect(() => parseUnits('1'.repeat(81), 7)).toThrow(/too large/);
    expect(() => parseUnits('9'.repeat(60), 7)).toThrow(/supported range/);
    expect(() => parseUnits('170141183460469231731687303715884105728', 0)).toThrow(/supported range/);
    expect(parseUnits('170141183460469231731687303715884105727', 0)).toBe(
      170141183460469231731687303715884105727n,
    );
  });
});

describe('formatUnits', () => {
  it('formats base units with bounded precision', () => {
    expect(formatUnits(125_000_000n, 7, 7)).toBe('12.5');
    expect(formatUnits(1n, 7, 7)).toBe('0.0000001');
    expect(formatUnits(0n, 7, 7)).toBe('0');
  });
});

describe('byte encoders', () => {
  it('encodes i128 big-endian (including two\u2019s complement negatives)', () => {
    expect(i128ToBeBytes(1n).toString('hex')).toBe('0'.repeat(31) + '1');
    expect(i128ToBeBytes(-1n).toString('hex')).toBe('f'.repeat(32));
    expect(i128ToBeBytes(-(1n << 127n)).toString('hex')).toBe('8' + '0'.repeat(31));
    expect(() => i128ToBeBytes(1n << 127n)).toThrow(/overflow/);
    expect(() => i128ToBeBytes(-(1n << 127n) - 1n)).toThrow(/overflow/);
  });

  it('encodes u64 big-endian and rejects negatives/overflow', () => {
    expect(u64ToBeBytes(1).toString('hex')).toBe('0'.repeat(15) + '1');
    expect(u64ToBeBytes(0xffffffffffffffffn).toString('hex')).toBe('f'.repeat(16));
    expect(() => u64ToBeBytes(-1)).toThrow(/non-negative/);
    expect(() => u64ToBeBytes(1n << 64n)).toThrow(/overflow/);
  });
});
