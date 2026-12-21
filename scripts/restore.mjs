import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { loadEnv } from './load-env.mjs';

/**
 * Restore a COLXPND database backup.
 *
 * STOP the application before restoring. The script validates the backup,
 * copies it into place atomically, and removes stale WAL/SHM sidecar files.
 *
 * Usage: node scripts/restore.mjs <backup.db> [--force]
 */
loadEnv();

const sourceArg = process.argv[2];
const force = process.argv.includes('--force');
if (!sourceArg) {
  console.error('Usage: node scripts/restore.mjs <backup.db> [--force]');
  process.exit(1);
}
const source = path.resolve(sourceArg);
if (!fs.existsSync(source)) {
  console.error(`[colxpnd] backup not found: ${source}`);
  process.exit(1);
}

// Validate that the backup is a readable SQLite database with integrity.
const backup = new Database(source, { readonly: true, fileMustExist: true });
try {
  const result = backup.pragma('integrity_check', { simple: true });
  if (result !== 'ok') {
    throw new Error(`integrity_check failed: ${String(result)}`);
  }
  const hasMigrations = backup
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='__drizzle_migrations'")
    .get();
  if (!hasMigrations) {
    throw new Error('backup does not contain COLXPND migrations table');
  }
} finally {
  backup.close();
}

const configuredPath = process.env.SQLITE_PATH || './data/colxpnd.db';
const dbPath = path.isAbsolute(configuredPath) ? configuredPath : path.resolve(process.cwd(), configuredPath);

if (fs.existsSync(dbPath) && !force) {
  console.error(`[colxpnd] target already exists at ${dbPath}. Re-run with --force to overwrite (app must be stopped).`);
  process.exit(1);
}

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const tmpTarget = `${dbPath}.restore-tmp-${Date.now()}`;
fs.copyFileSync(source, tmpTarget);
for (const sidecar of [`${dbPath}-wal`, `${dbPath}-shm`]) {
  if (fs.existsSync(sidecar)) fs.rmSync(sidecar);
}
fs.renameSync(tmpTarget, dbPath);
console.log(`[colxpnd] restored ${source} -> ${dbPath}. Run "npm run db:migrate" and restart the app.`);
