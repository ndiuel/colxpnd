/** Parse a human decimal string (e.g. "12.5") into integer base units. */
export function parseUnits(value: string, decimals: number): bigint {
  const trimmed = String(value ?? '').trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error('Enter a positive amount');
  }
  // Bound input length before BigInt conversion to avoid CPU/memory abuse.
  if (trimmed.length > 80) {
    throw new Error('Amount is too large');
  }
  const [whole, fraction = ''] = trimmed.split('.');
  if (fraction.length > decimals) {
    throw new Error(`Amount supports at most ${decimals} decimal places`);
  }
  const padded = fraction.padEnd(decimals, '0');
  const result = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(padded || '0');
  if (result > (1n << 127n) - 1n) {
    throw new Error('Amount exceeds the supported range');
  }
  return result;
}

/** Format integer base units into a human decimal string (no grouping). */
export function formatUnits(value: bigint, decimals: number, maxFractionDigits = 4): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const fraction = abs % base;
  if (maxFractionDigits <= 0) {
    return `${negative ? '-' : ''}${whole.toString()}`;
  }
  const fracStr = fraction.toString().padStart(decimals, '0').slice(0, Math.min(decimals, maxFractionDigits));
  const trimmedFraction = fracStr.replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole.toString()}${trimmedFraction ? `.${trimmedFraction}` : ''}`;
}

/** Convert base units to a JS number (for display and quote estimates only). */
export function unitsToNumber(value: bigint | string, decimals: number): number {
  const raw = typeof value === 'string' ? BigInt(value) : value;
  const base = 10 ** decimals;
  return Number(raw / BigInt(10 ** Math.max(0, decimals - 6))) / 10 ** Math.min(decimals, 6);
}

export function safeBigInt(value: string | bigint | undefined | null): bigint {
  if (value === undefined || value === null || value === '') return 0n;
  try {
    return typeof value === 'bigint' ? value : BigInt(value);
  } catch {
    return 0n;
  }
}

/** Format a base-unit amount using dynamic significant digits for tiny assets. */
export function formatSmartAmount(value: bigint, decimals: number): string {
  const num = unitsToNumber(value, decimals);
  if (num === 0) return '0';
  if (num >= 1000) return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (num >= 1) return formatUnits(value, decimals, 4);
  if (num >= 0.0001) return formatUnits(value, decimals, 6);
  const full = formatUnits(value, decimals, Math.min(decimals, 8));
  return full;
}

export function formatUsd(value: number, options?: { compact?: boolean }): string {
  if (!Number.isFinite(value)) return '$0.00';
  if (options?.compact && Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(2)}M`;
  }
  if (options?.compact && Math.abs(value) >= 10_000) {
    return `$${(value / 1_000).toFixed(1)}K`;
  }
  return value.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatPercent(value: number, fractionDigits = 2): string {
  if (!Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(fractionDigits)}%`;
}

export function shortAddress(address: string, chars = 4): string {
  if (!address) return '';
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}…${address.slice(-chars)}`;
}

/** Add a percentage buffer to an amount in base units (ceil). */
export function addBufferCeil(amount: bigint, bps: number): bigint {
  return (amount * BigInt(10_000 + bps) + 9_999n) / 10_000n;
}

/** Convert a signed base-unit value to a 16-byte big-endian two's-complement i128. */
export function i128ToBeBytes(value: bigint): Buffer {
  const min = -(1n << 127n);
  const max = (1n << 127n) - 1n;
  if (value < min || value > max) throw new Error('i128 overflow');
  if (value < 0n) {
    const mod = 1n << 128n;
    const twos = mod + value;
    return Buffer.from(twos.toString(16).padStart(32, '0'), 'hex');
  }
  const hex = value.toString(16);
  return Buffer.from(hex.padStart(32, '0'), 'hex');
}

export function u64ToBeBytes(value: bigint | number): Buffer {
  const big = BigInt(value);
  if (big < 0n) throw new Error('u64 must be non-negative');
  const hex = big.toString(16);
  if (hex.length > 16) throw new Error('u64 overflow');
  return Buffer.from(hex.padStart(16, '0'), 'hex');
}
