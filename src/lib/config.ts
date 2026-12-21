import { Keypair, Networks } from '@stellar/stellar-sdk';

export type ColxpndNetwork = 'testnet' | 'public';

export interface AppConfig {
  nodeEnv: string;
  appUrl: string;
  sqlitePath: string;
  network: ColxpndNetwork;
  networkPassphrase: string;
  rpcUrl: string;
  horizonUrl: string;
  poolAddress: string;
  usdcAddress: string;
  usdcIssuer: string;
  adapterAddress: string;
  intentSignerSecret: string;
  intentSignerPublicKey: string;
  apiSecret: string;
  webhookSigningSecret: string;
  explorerBaseUrl: string;
  demoMerchantName: string;
  demoMerchantWallet: string;
  demoMerchantApiKey: string;
  isTestnet: boolean;
}

const TESTNET_DEFAULTS = {
  rpcUrl: 'https://soroban-testnet.stellar.org',
  horizonUrl: 'https://horizon-testnet.stellar.org',
  poolAddress: 'CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF',
  usdcAddress: 'CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU',
  usdcIssuer: 'GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56',
  adapterAddress: 'CBUAIQIFL5YHA4YWKY3KHG5PB6EOFTW2UIMQTXVLHYVAFI6YICWQYGRA',
};

function readEnv(name: string, fallback = ''): string {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : value;
}

let cached: AppConfig | null = null;

const INSECURE_SECRETS = new Set([
  'dev-api-secret-change-me',
  'dev-webhook-secret-change-me',
  'change-me-to-a-long-random-string',
  'change-me-to-another-long-random-string',
]);

/**
 * Fail closed in production if predictable signing/pepper secrets are used.
 * Skipped during `next build` so builds can run without runtime secrets.
 */
function assertProductionSecrets(apiSecret: string, webhookSigningSecret: string): void {
  if (readEnv('NODE_ENV', 'development') !== 'production') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  const problems: string[] = [];
  if (process.env.API_SECRET === undefined || apiSecret.length < 32 || INSECURE_SECRETS.has(apiSecret)) {
    problems.push('API_SECRET must be set to a random value of at least 32 characters');
  }
  if (
    process.env.WEBHOOK_SIGNING_SECRET === undefined ||
    webhookSigningSecret.length < 32 ||
    INSECURE_SECRETS.has(webhookSigningSecret)
  ) {
    problems.push('WEBHOOK_SIGNING_SECRET must be set to a random value of at least 32 characters');
  }
  if (problems.length > 0) {
    throw new Error(`Refusing to run with insecure production configuration: ${problems.join('; ')}.`);
  }
}

export function getConfig(): AppConfig {
  if (cached) return cached;

  const network: ColxpndNetwork = readEnv('STELLAR_NETWORK', 'testnet') === 'public' ? 'public' : 'testnet';
  const isTestnet = network !== 'public';
  const networkPassphrase = isTestnet ? Networks.TESTNET : Networks.PUBLIC;

  const intentSignerSecret = readEnv('INTENT_SIGNER_SECRET');
  let intentSignerPublicKey = readEnv('INTENT_SIGNER_PUBLIC_KEY');
  if (!intentSignerPublicKey && intentSignerSecret) {
    try {
      intentSignerPublicKey = Keypair.fromSecret(intentSignerSecret).publicKey();
    } catch {
      // Leave empty; chain operations that need the attestor will report a clear error.
    }
  }

  const config: AppConfig = {
    nodeEnv: readEnv('NODE_ENV', 'development'),
    appUrl: readEnv('APP_URL', 'http://localhost:3000'),
    sqlitePath: readEnv('SQLITE_PATH', './data/colxpnd.db'),
    network,
    networkPassphrase,
    rpcUrl: readEnv('SOROBAN_RPC_URL', isTestnet ? TESTNET_DEFAULTS.rpcUrl : ''),
    horizonUrl: readEnv('STELLAR_HORIZON_URL', isTestnet ? TESTNET_DEFAULTS.horizonUrl : ''),
    poolAddress: readEnv('BLEND_POOL_ADDRESS', isTestnet ? TESTNET_DEFAULTS.poolAddress : ''),
    usdcAddress: readEnv('USDC_CONTRACT_ADDRESS', isTestnet ? TESTNET_DEFAULTS.usdcAddress : ''),
    usdcIssuer: readEnv('USDC_ISSUER', isTestnet ? TESTNET_DEFAULTS.usdcIssuer : ''),
    adapterAddress: readEnv('COLXPND_ADAPTER_ADDRESS', isTestnet ? TESTNET_DEFAULTS.adapterAddress : ''),
    intentSignerSecret,
    intentSignerPublicKey,
    apiSecret: readEnv('API_SECRET', 'dev-api-secret-change-me'),
    webhookSigningSecret: readEnv('WEBHOOK_SIGNING_SECRET', 'dev-webhook-secret-change-me'),
    explorerBaseUrl: isTestnet
      ? 'https://stellar.expert/explorer/testnet'
      : 'https://stellar.expert/explorer/public',
    demoMerchantName: readEnv('DEMO_MERCHANT_NAME', 'Northstar Supply Co.'),
    demoMerchantWallet: readEnv('DEMO_MERCHANT_WALLET'),
    demoMerchantApiKey: readEnv('DEMO_MERCHANT_API_KEY'),
    isTestnet,
  };

  assertProductionSecrets(config.apiSecret, config.webhookSigningSecret);
  cached = config;
  return config;
}

/** Clear cached env (used by tests). */
export function resetConfigCache(): void {
  cached = null;
}

export function requireAdapterConfig(): Pick<
  AppConfig,
  'adapterAddress' | 'poolAddress' | 'usdcAddress' | 'networkPassphrase' | 'rpcUrl'
> {
  const c = getConfig();
  if (!c.adapterAddress) throw new Error('COLXPND_ADAPTER_ADDRESS is not configured');
  if (!c.poolAddress) throw new Error('BLEND_POOL_ADDRESS is not configured');
  if (!c.usdcAddress) throw new Error('USDC_CONTRACT_ADDRESS is not configured');
  if (!c.rpcUrl) throw new Error('SOROBAN_RPC_URL is not configured');
  return c;
}

export function requireIntentSigner(): Keypair {
  const c = getConfig();
  if (!c.intentSignerSecret) {
    throw new Error('INTENT_SIGNER_SECRET is not configured');
  }
  return Keypair.fromSecret(c.intentSignerSecret);
}
