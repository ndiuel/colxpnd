import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { loadEnv } from './load-env.mjs';

loadEnv();

const configuredPath = process.env.SQLITE_PATH || './data/colxpnd.db';
const dbPath = path.isAbsolute(configuredPath) ? configuredPath : path.resolve(process.cwd(), configuredPath);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const sqlite = new Database(dbPath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');
sqlite.pragma('synchronous = NORMAL');

const db = drizzle(sqlite);
const migrationsFolder = path.resolve(process.cwd(), 'drizzle');

try {
  migrate(db, { migrationsFolder });
  console.log(`[colxpnd] migrations applied to ${dbPath}`);
} finally {
  sqlite.pragma('wal_checkpoint(TRUNCATE)');
  sqlite.close();
}
