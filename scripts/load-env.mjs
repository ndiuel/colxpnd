import fs from 'node:fs';
import path from 'node:path';

/**
 * Minimal .env loader for standalone scripts (migrations, seeding, backups).
 * Existing process environment variables always win (e.g. Railway variables).
 */
export function loadEnv(cwd = process.cwd()) {
  for (const filename of ['.env.local', '.env']) {
    const file = path.join(cwd, filename);
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const rawLine of text.split(/\r?\n/)) {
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
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}
