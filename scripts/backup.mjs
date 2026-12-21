import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { loadEnv } from './load-env.mjs';

/**
 * WAL-safe SQLite backup using the SQLite Online Backup API exposed by
 * better-sqlite3. Safe to run while the app is active.
 *
 * Usage: node scripts/backup.mjs [destination.db]
 */
loadEnv();

const configuredPath = process.env.SQLITE_PATH || './data/colxpnd.db';
const dbPath = path.isAbsolute(configuredPath) ? configuredPath : path.resolve(process.cwd(), configuredPath);
if (!fs.existsSync(dbPath)) {
  console.error(`[colxpnd] database not found at ${dbPath}`);
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const destination = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(process.cwd(), 'backups', `colxpnd-${stamp}.db`);
fs.mkdirSync(path.dirname(destination), { recursive: true });

const sqlite = new Database(dbPath, { readonly: true, fileMustExist: true });
try {
  await sqlite.backup(destination);
  console.log(`[colxpnd] backup written to ${destination}`);
} finally {
  sqlite.close();
}
