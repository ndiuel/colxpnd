import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { getConfig } from '@/lib/config';
import * as schema from './schema';

export type Db = BetterSQLite3Database<typeof schema>;

interface DbHandle {
  sqlite: Database.Database;
  db: Db;
  path: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __colxpndDb: DbHandle | undefined;
}

export function resolveSqlitePath(): string {
  const configured = getConfig().sqlitePath;
  return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
}

export function configureSqlite(sqlite: Database.Database): void {
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  sqlite.pragma('synchronous = NORMAL');
}

export function getDbHandle(): DbHandle {
  if (globalThis.__colxpndDb) return globalThis.__colxpndDb;
  const dbPath = resolveSqlitePath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const sqlite = new Database(dbPath);
  configureSqlite(sqlite);
  const db = drizzle(sqlite, { schema });
  globalThis.__colxpndDb = { sqlite, db, path: dbPath };
  return globalThis.__colxpndDb;
}

export function getDb(): Db {
  return getDbHandle().db;
}

export function closeDb(): void {
  if (globalThis.__colxpndDb) {
    try {
      globalThis.__colxpndDb.sqlite.pragma('wal_checkpoint(TRUNCATE)');
      globalThis.__colxpndDb.sqlite.close();
    } catch {
      // ignore close errors during shutdown
    }
    globalThis.__colxpndDb = undefined;
  }
}

export function runInTransaction<T>(fn: (db: Db) => T): T {
  return getDb().transaction((tx) => fn(tx as unknown as Db));
}
