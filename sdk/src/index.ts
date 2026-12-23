/**
 * @colxpnd/sdk — Official TypeScript client for the COLXPND API.
 *
 * Security model: the SDK never sees a user's private key or seed phrase. It
 * creates payment intents server-side with a merchant API key and returns
 * unsigned Stellar/Soroban transactions that the user signs in their wallet.
 */

export interface ColxpndOptions {
  apiKey?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
}

export class ColxpndApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ColxpndApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface QuoteRequest {
  wallet: string;
  collateralAsset: string;
  collateralAmount: string | number;
  borrowAmount: string | number;
}

export interface BorrowQuote {
  id: string;
  wallet: string;
  collateral: {
    asset: string;
    symbol: string;
    name: string;
    decimals: number;
    amount: string;
    amountRaw: string;
    walletBalance: string;
    walletBalanceRaw: string;
    priceUsd: number;
    collateralFactor: number;
    valueUsd: number;
  };
  borrow: {
    asset: string;
    symbol: string;
    decimals: number;
    amount: string;
    amountRaw: string;
    priceUsd: number;
    liabilityFactor: number;
    borrowApr: number;
    dailyInterestUsd: number;
    availableLiquidity: number;
    maxBorrowableNow: number;
  };
  position: {
    collateralValueUsdBefore: number;
    liabilityValueUsdBefore: number;
    borrowLimitUsdBefore: number;
    healthFactorBefore: number | null;
    borrowingCapacityUsdcBefore: number;
    existingCollateralValueUsd: number;
    existingLiabilityValueUsd: number;
    collateralValueUsdAfter: number;
    liabilityValueUsdAfter: number;
    borrowLimitUsdAfter: number;
    healthFactorAfter: number | null;
    borrowingCapacityUsdcAfter: number;
  };
  requiresUsdcTrustline: boolean;
  warnings: string[];
  expiresAt: number;
  createdAt: number;
}

export interface PreparedBorrow {
  quote: BorrowQuote;
  xdr: string;
  hash: string;
  networkPassphrase: string;
  usdcAsset: string | null;
  expiresAt: string;
}

export interface PaymentIntent {
  id: string;
  status: 'pending' | 'processing' | 'paid' | 'failed' | 'expired';
  amount: string;
  amountRaw: string;
  currency: string;
  orderId: string;
  description: string | null;
  merchant: { id: string; name: string; walletAddress: string };
  customerWallet: string | null;
  txHash: string | null;
  paidAt: string | null;
  expiresAt: string;
  createdAt: string;
  expiresAtMs: number;
  /** Hosted payment page URL for this intent (open in a browser, no integration needed). */
  checkoutUrl: string;
}

export interface CreatePaymentInput {
  amount: string | number;
  currency?: string;
  orderId: string;
  customerWallet?: string;
  description?: string;
  expiresInSeconds?: number;
  metadata?: Record<string, unknown>;
}

export interface UsdcPaymentQuote {
  method: 'usdc';
  wallet: string;
  amount: string;
  amountRaw: string;
  currency: 'USDC';
  walletUsdcBalance: string;
  walletUsdcBalanceRaw: string;
  merchant: { name: string; walletAddress: string };
  expiresAt: string;
  warnings: string[];
}

export interface PreparedPayment {
  payment: PaymentIntent;
  method: 'colxpnd' | 'usdc';
  quote: BorrowQuote | UsdcPaymentQuote;
  xdr: string;
  hash: string;
  networkPassphrase: string;
  adapterAddress?: string;
  expiresAt: string;
}

export interface PreparePaymentInput {
  paymentId: string;
  wallet: string;
  method?: 'colxpnd' | 'usdc';
  collateralAsset?: string;
  collateralAmount?: string | number;
}

export interface TokenBalance {
  trustline: boolean;
  balanceRaw: string;
  balance: number;
  spendableRaw: string;
  spendable: number;
}

export interface PositionOverview {
  wallet: string;
  network: {
    name: string;
    passphrase: string;
    rpcUrl: string;
    horizonUrl: string;
    explorerBaseUrl: string;
  };
  contracts: { pool: string; usdc: string; adapter: string };
  pool: {
    id: string;
    name: string;
    status: number;
    oracle: string;
    usdcAvailableLiquidity: number;
    usdcBorrowApr: number;
    usdcSupplyApr: number;
  };
  balances: {
    funded: boolean;
    xlmBalanceRaw: string;
    xlmBalance: number;
    xlmSpendableRaw: string;
    xlmSpendable: number;
    usdcTrustline: boolean;
    usdcBalanceRaw: string;
    usdcBalance: number;
    tokens: Record<string, TokenBalance>;
  };
  collateral: Array<{
    assetId: string;
    symbol: string;
    name: string;
    decimals: number;
    collateralRaw: string;
    collateral: number;
    collateralValueUsd: number;
    cFactor: number;
  }>;
  liabilities: Array<{
    assetId: string;
    symbol: string;
    decimals: number;
    liabilitiesRaw: string;
    liabilities: number;
    liabilityValueUsd: number;
    borrowApr: number;
    lFactor: number;
  }>;
  supply: Array<{
    assetId: string;
    symbol: string;
    supplyRaw: string;
    supply: number;
    supplyValueUsd: number;
  }>;
  totals: {
    collateralValueUsd: number;
    borrowLimitUsd: number;
    liabilityValueUsd: number;
    effectiveLiabilityUsd: number;
    healthFactor: number | null;
    borrowingCapacityUsd: number;
    borrowingCapacityUsdc: number;
    ltv: number | null;
  };
  supportedCollateral: Array<{
    assetId: string;
    symbol: string;
    name: string;
    decimals: number;
    cFactor: number;
    lFactor: number;
    priceUsd: number;
    borrowApr: number;
    supplyApr: number;
    priceStale: boolean;
    walletBalance: string;
    walletBalanceRaw: string;
    hasTrustline: boolean;
    isUsdc: boolean;
  }>;
  reserves: Array<{
    assetId: string;
    symbol: string;
    name: string;
    decimals: number;
    cFactor: number;
    lFactor: number;
    priceUsd: number;
    borrowApr: number;
    supplyApr: number;
    availableLiquidity: number;
    totalSupply: number;
    totalLiabilities: number;
    utilization: number;
    maxUtil: number;
    isUsdc: boolean;
    enabled: boolean;
    priceStale: boolean;
  }>;
  recentTransactions: TransactionView[];
  warnings: string[];
  refreshedAt: string;
}

export interface TransactionView {
  id: string;
  hash: string;
  kind: string;
  wallet: string;
  status: 'submitted' | 'success' | 'failed' | 'unverified' | string;
  ledger: number | null;
  amountRaw: string | null;
  asset: string | null;
  orderRef: string | null;
  paymentIntentId: string | null;
  error: string | null;
  explorerUrl: string;
  createdAt: number;
  verifiedAt: number | null;
  metadata: Record<string, unknown> | null;
}

export interface TransactionResult {
  transaction: TransactionView;
  payment?: PaymentIntent;
}

export interface RepayInterestBreakdown {
  principalRaw: string;
  principal: string;
  accruedInterestRaw: string;
  accruedInterest: string;
  repayPrincipalRaw: string;
  repayPrincipal: string;
  repayInterestRaw: string;
  repayInterest: string;
  totalRepayRaw: string;
  totalRepay: string;
  remainingPrincipalRaw: string;
  remainingPrincipal: string;
  remainingAccruedInterestRaw: string;
  remainingAccruedInterest: string;
  borrowApr: number;
  source: 'recorded_activity' | 'current_debt';
}

export interface WithdrawableAsset {
  assetId: string;
  symbol: string;
  decimals: number;
  priceUsd: number;
  collateralFactor: number;
  suppliedRaw: string;
  supplied: string;
  withdrawableRaw: string;
  withdrawable: string;
  withdrawableValueUsd: number;
}

export interface RepaySummary {
  wallet: string;
  repayAmount: string;
  repayAmountRaw: string;
  repayFull: boolean;
  debtBeforeRaw: string;
  debtBefore: string;
  debtAfterRaw: string;
  debtAfter: string;
  principalBeforeRaw: string;
  principalBefore: string;
  accruedInterestBeforeRaw: string;
  accruedInterestBefore: string;
  healthFactorBefore: number | null;
  healthFactorAfter: number | null;
  interest: RepayInterestBreakdown;
  withdrawable: WithdrawableAsset[];
  withdrawAsset: string | null;
  withdrawAssetSymbol: string | null;
  withdrawAmount: string | null;
  withdrawAmountRaw: string | null;
}

export interface RepayQuote {
  summary: RepaySummary;
  warnings: string[];
}

export interface PreparedRepay {
  xdr: string;
  hash: string;
  networkPassphrase: string;
  summary: RepaySummary;
}

export interface PreparedWithdraw {
  xdr: string;
  hash: string;
  networkPassphrase: string;
  asset: string;
  symbol: string;
  amount: string;
  amountRaw: string;
}

export interface WebhookEndpointInfo {
  id: string;
  url: string;
  description: string | null;
  active: boolean;
  createdAt: number;
  updatedAt?: number;
  secretPreview?: string;
  secret?: string;
}

function randomIdempotencyKey(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `idem_${Date.now()}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
}

export class Colxpnd {
  private apiKey?: string;
  private baseUrl: string;
  private fetchImpl: typeof fetch;

  constructor(options: ColxpndOptions = {}) {
    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl ?? (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000')).replace(/\/$/, '');
    this.fetchImpl = options.fetch ?? fetch.bind(globalThis);
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    opts?: { auth?: boolean; idempotencyKey?: string; headers?: Record<string, string> },
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json', ...(opts?.headers ?? {}) };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts?.auth) {
      if (!this.apiKey) {
        throw new ColxpndApiError(401, 'missing_api_key', 'This method requires a merchant API key in the Colxpnd constructor.');
      }
      headers.Authorization = `Bearer ${this.apiKey}`;
    }
    if (opts?.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      throw new ColxpndApiError(0, 'network_error', err instanceof Error ? err.message : 'Network request failed.');
    }
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    if (!res.ok) {
      const error = json?.error;
      throw new ColxpndApiError(
        res.status,
        error?.code ?? 'api_error',
        error?.message ?? `Request failed with HTTP ${res.status}`,
        error?.details,
      );
    }
    return json as T;
  }

  readonly borrowing = {
    quote: async (input: QuoteRequest): Promise<BorrowQuote> => {
      const res = await this.request<{ quote: BorrowQuote }>('POST', '/api/v1/quotes', input);
      return res.quote;
    },
    prepare: (input: { quoteId: string }): Promise<PreparedBorrow> =>
      this.request<PreparedBorrow>('POST', '/api/v1/borrow/prepare', input),
  };

  readonly payments = {
    create: async (input: CreatePaymentInput, opts?: { idempotencyKey?: string }): Promise<PaymentIntent> => {
      const res = await this.request<{ payment: PaymentIntent }>('POST', '/api/v1/payments', input, {
        auth: true,
        idempotencyKey: opts?.idempotencyKey ?? randomIdempotencyKey(),
      });
      return res.payment;
    },
    get: async (id: string): Promise<PaymentIntent> => {
      const res = await this.request<{ payment: PaymentIntent }>('GET', `/api/v1/payments/${encodeURIComponent(id)}`, undefined, { auth: true });
      return res.payment;
    },
    list: (): Promise<{ merchant: { id: string; name: string; walletAddress: string }; payments: PaymentIntent[] }> =>
      this.request('GET', '/api/v1/payments', undefined, { auth: true }),
  };

  readonly checkout = {
    getPayment: async (id: string): Promise<PaymentIntent> => {
      const res = await this.request<{ payment: PaymentIntent }>(
        'GET',
        `/api/v1/payments/${encodeURIComponent(id)}/status`,
      );
      return res.payment;
    },
    prepare: (input: PreparePaymentInput): Promise<PreparedPayment> => {
      const { paymentId, ...body } = input;
      return this.request<PreparedPayment>(
        'POST',
        `/api/v1/payments/${encodeURIComponent(paymentId)}/prepare`,
        body,
      );
    },
  };

  readonly positions = {
    get: (wallet: string): Promise<PositionOverview> =>
      this.request<PositionOverview>('GET', `/api/v1/positions?wallet=${encodeURIComponent(wallet)}`),
  };

  readonly repayment = {
    quote: (input: { wallet: string; amount?: string | number; repayFull?: boolean }): Promise<RepayQuote> =>
      this.request<RepayQuote>('POST', '/api/v1/repay/quote', input),
    prepare: (input: {
      wallet: string;
      amount?: string | number;
      repayFull?: boolean;
      withdrawAsset?: string;
      withdrawAmount?: string | number;
    }): Promise<PreparedRepay> => this.request<PreparedRepay>('POST', '/api/v1/repay/prepare', input),
  };

  readonly withdraw = {
    prepare: (input: { wallet: string; asset: string; amount: string | number }): Promise<PreparedWithdraw> =>
      this.request<PreparedWithdraw>('POST', '/api/v1/withdraw/prepare', input),
  };

  readonly transactions = {
    submit: (signedXdr: string): Promise<TransactionResult> =>
      this.request<TransactionResult>('POST', '/api/v1/transactions', { signedXdr }),
    get: (hash: string): Promise<TransactionResult> =>
      this.request<TransactionResult>('GET', `/api/v1/transactions/${encodeURIComponent(hash)}`),
    verify: (hash: string): Promise<TransactionResult> =>
      this.request<TransactionResult>('GET', `/api/v1/transactions/${encodeURIComponent(hash)}`),
    list: async (wallet: string): Promise<TransactionView[]> => {
      const res = await this.request<{ transactions: TransactionView[] }>(
        'GET',
        `/api/v1/transactions?wallet=${encodeURIComponent(wallet)}`,
      );
      return res.transactions;
    },
    waitForTransaction: async (
      hash: string,
      opts?: { attempts?: number; intervalMs?: number },
    ): Promise<TransactionResult> => {
      const attempts = opts?.attempts ?? 20;
      const intervalMs = opts?.intervalMs ?? 1500;
      let last: TransactionResult | null = null;
      for (let i = 0; i < attempts; i++) {
        last = await this.transactions.get(hash);
        const status = last.transaction.status;
        if (status === 'success' || status === 'failed' || status === 'unverified') return last;
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
      return last!;
    },
  };

  readonly webhooks = {
    list: (): Promise<{ endpoints: WebhookEndpointInfo[]; deliveries: any[] }> =>
      this.request('GET', '/api/v1/webhooks', undefined, { auth: true }),
    create: (input: { url: string; description?: string; secret?: string }): Promise<{ endpoint: WebhookEndpointInfo; secret: string }> =>
      this.request('POST', '/api/v1/webhooks', input, { auth: true }),
    remove: (id: string): Promise<{ deleted: boolean }> =>
      this.request('DELETE', `/api/v1/webhooks/${encodeURIComponent(id)}`, undefined, { auth: true }),
    retryDelivery: (deliveryId: string): Promise<{ delivery: any }> =>
      this.request('POST', `/api/v1/webhooks/deliveries/${encodeURIComponent(deliveryId)}/retry`, undefined, { auth: true }),
  };

  readonly merchants = {
    me: (): Promise<{ merchant: { id: string; name: string; walletAddress: string } }> =>
      this.request('GET', '/api/v1/merchants/me', undefined, { auth: true }),
  };
}

export default Colxpnd;
