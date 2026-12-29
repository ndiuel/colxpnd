import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = process.env.COLXPND_ENV_FILE
  ? path.resolve(process.env.COLXPND_ENV_FILE)
  : path.join(root, '.env.local');
const exampleFile = path.join(root, '.env.example');

const DEMO_WALLET = 'GBG6KJAUXNKOQDTWYNUWOC7RQI24GBE2L2OQVTUGQVS66GQUVQHWND6S';
const DEMO_REGISTRATION_TX = '409c846c440e3a2097727169a1d2044a6873105bed6bb6e15efb8ea7ebab600d';
const PLACEHOLDER_SECRETS = new Set([
  'change-me-to-a-long-random-string',
  'change-me-to-another-long-random-string',
  'dev-api-secret-change-me',
  'dev-webhook-secret-change-me',
]);
const DEMO_API_KEY_PLACEHOLDER = 'colx_test_local_demo_key_replace_me';

function randomHex(bytes) {
  return crypto.randomBytes(bytes).toString('hex');
}

function normalizeEol(text) {
  return text.replace(/\r\n?/g, '\n');
}

function readEnvText(text) {
  const values = {};
  for (const rawLine of normalizeEol(text).split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function setEnvValue(text, key, value) {
  const normalized = normalizeEol(text);
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  if (pattern.test(normalized)) return normalized.replace(pattern, `${key}=${value}`);
  return `${normalized.replace(/\s*$/, '')}\n${key}=${value}\n`;
}

function needsSecret(value) {
  return !value || PLACEHOLDER_SECRETS.has(value);
}

function needsDemoKey(value) {
  return !value || value === DEMO_API_KEY_PLACEHOLDER;
}

if (!fs.existsSync(envFile)) {
  if (!fs.existsSync(exampleFile)) {
    console.error('[colxpnd] Missing .env.example — cannot create local .env.local.');
    process.exit(1);
  }
  let text = normalizeEol(fs.readFileSync(exampleFile, 'utf8'));
  const values = readEnvText(text);
  if (needsSecret(values.API_SECRET)) text = setEnvValue(text, 'API_SECRET', randomHex(32));
  if (needsSecret(values.WEBHOOK_SIGNING_SECRET)) text = setEnvValue(text, 'WEBHOOK_SIGNING_SECRET', randomHex(32));
  if (!values.DEMO_MERCHANT_WALLET) text = setEnvValue(text, 'DEMO_MERCHANT_WALLET', DEMO_WALLET);
  if (!values.DEMO_MERCHANT_REGISTRATION_TX) text = setEnvValue(text, 'DEMO_MERCHANT_REGISTRATION_TX', DEMO_REGISTRATION_TX);
  if (needsDemoKey(values.DEMO_MERCHANT_API_KEY)) {
    text = setEnvValue(text, 'DEMO_MERCHANT_API_KEY', `colx_test_${randomHex(24)}`);
  }
  fs.writeFileSync(envFile, text.endsWith('\n') ? text : `${text}\n`, { encoding: 'utf8', mode: 0o600 });
  console.log(`[colxpnd] created ${path.basename(envFile)} with local development defaults (gitignored)`);
} else {
  let text = normalizeEol(fs.readFileSync(envFile, 'utf8'));
  const values = readEnvText(text);
  const updates = [];
  if (needsSecret(values.API_SECRET)) {
    text = setEnvValue(text, 'API_SECRET', randomHex(32));
    updates.push('API_SECRET');
  }
  if (needsSecret(values.WEBHOOK_SIGNING_SECRET)) {
    text = setEnvValue(text, 'WEBHOOK_SIGNING_SECRET', randomHex(32));
    updates.push('WEBHOOK_SIGNING_SECRET');
  }
  if (!values.DEMO_MERCHANT_WALLET) {
    text = setEnvValue(text, 'DEMO_MERCHANT_WALLET', DEMO_WALLET);
    updates.push('DEMO_MERCHANT_WALLET');
  }
  if (!values.DEMO_MERCHANT_REGISTRATION_TX) {
    text = setEnvValue(text, 'DEMO_MERCHANT_REGISTRATION_TX', DEMO_REGISTRATION_TX);
    updates.push('DEMO_MERCHANT_REGISTRATION_TX');
  }
  if (needsDemoKey(values.DEMO_MERCHANT_API_KEY)) {
    text = setEnvValue(text, 'DEMO_MERCHANT_API_KEY', `colx_test_${randomHex(24)}`);
    updates.push('DEMO_MERCHANT_API_KEY');
  }
  if (updates.length > 0) {
    fs.writeFileSync(envFile, text.endsWith('\n') ? text : `${text}\n`, { encoding: 'utf8' });
    console.log(`[colxpnd] filled local dev defaults in ${path.basename(envFile)}: ${updates.join(', ')}`);
  }
}

const envText = fs.readFileSync(envFile, 'utf8');
const envValues = readEnvText(envText);
const childEnv = { ...envValues, ...process.env };

if (!fs.existsSync(path.join(root, 'node_modules'))) {
  console.error('[colxpnd] Dependencies are not installed. Run `npm install` first.');
  process.exit(1);
}

function runNode(args, label) {
  const result = spawnSync(process.execPath, args, { cwd: root, env: childEnv, stdio: 'inherit' });
  if (result.error) {
    console.error(`[colxpnd] ${label} failed: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log('[colxpnd] applying database migrations...');
runNode([path.join(root, 'scripts', 'migrate.mjs')], 'migration');

console.log('[colxpnd] seeding demo merchant and webhook receiver...');
runNode(
  [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(root, 'scripts', 'seed.ts')],
  'seed',
);

if (!childEnv.INTENT_SIGNER_SECRET) {
  console.log(
    '[colxpnd] note: INTENT_SIGNER_SECRET is blank. Local UI, wallet flows, SDK, and developer console work; ' +
      'full attestor-signed Borrow & Pay checkout is live at the deployed app (or can be tested with your own ' +
      'adapter and matching attestor key — see contracts/README.md).',
  );
}

console.log('[colxpnd] local demo ready.');
