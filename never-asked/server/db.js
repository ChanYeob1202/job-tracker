import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(__dirname, '..');
const LOCAL_DIR = path.join(ROOT, '.pglite');
const SECRET_PATH = path.join(LOCAL_DIR, 'secret');
const MIGRATIONS_DIR = path.join(ROOT, 'migrations');

const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';
const published = (process.env.CURSOR_APP_ID?.trim() ?? '') !== '';
const cache = globalThis;

export function now() {
  return Date.now();
}

export function id() {
  return crypto.randomBytes(16).toString('hex');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function storageBackend() {
  return databaseUrl ? 'postgres' : 'pglite';
}

async function readLocalSecret() {
  if (published) return '';
  await mkdir(LOCAL_DIR, { recursive: true });
  if (!fs.existsSync(SECRET_PATH)) return '';
  return fs.readFileSync(SECRET_PATH, 'utf8').trim();
}

async function writeLocalSecret(value) {
  if (published) return;
  await mkdir(LOCAL_DIR, { recursive: true });
  await writeFile(SECRET_PATH, value, { mode: 0o600 });
}

export async function getSecret() {
  if (process.env.APP_SECRET && process.env.APP_SECRET.length >= 32) {
    return process.env.APP_SECRET;
  }

  const existing = await one('SELECT value FROM app_settings WHERE key = $1', ['app_secret']);
  if (existing?.value && String(existing.value).length >= 32) {
    return String(existing.value);
  }

  const local = await readLocalSecret();
  const secret = local.length >= 32 ? local : crypto.randomBytes(48).toString('hex');
  await sql(
    `INSERT INTO app_settings (key, value, created_at)
     VALUES ($1, $2, $3)
     ON CONFLICT (key) DO NOTHING`,
    ['app_secret', secret, now()]
  );
  const stored = await one('SELECT value FROM app_settings WHERE key = $1', ['app_secret']);
  const value = String(stored?.value || secret);
  await writeLocalSecret(value);
  return value;
}

function keyFromSecret(secret) {
  return crypto.createHash('sha256').update(secret).digest();
}

let secretCache = null;
async function secret() {
  if (!secretCache) secretCache = await getSecret();
  return secretCache;
}

export async function encryptToken(token) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyFromSecret(await secret()), iv);
  const enc = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64');
}

export async function decryptToken(payload) {
  const buf = Buffer.from(payload, 'base64');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const enc = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyFromSecret(await secret()), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}

async function applyMigrations(queryFn, execFn) {
  await execFn('create table if not exists schema_migrations (name text primary key)');
  const done = new Set((await queryFn('select name from schema_migrations')).map((r) => r.name));
  const files = (await readdir(MIGRATIONS_DIR).catch(() => [])).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files.filter((f) => !done.has(f))) {
    const migration = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    await execFn(migration);
    await queryFn('insert into schema_migrations (name) values ($1)', [file]);
  }
}

async function startLocal() {
  await mkdir(LOCAL_DIR, { recursive: true });
  const db = new PGlite(process.env.NODE_ENV === 'production' && !published ? undefined : LOCAL_DIR);
  try {
    await applyMigrations(
      async (text, params = []) => (await db.query(text, params)).rows,
      async (text) => { await db.exec(text); }
    );
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

async function getClient() {
  if (databaseUrl !== '') {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    if (!cache.dbMigrated) {
      cache.dbMigrated = applyMigrations(
        async (text, params = []) => (await cache.dbPool.query(text, params)).rows,
        async (text) => { await cache.dbPool.query(text); }
      ).catch((error) => {
        cache.dbMigrated = undefined;
        throw error;
      });
    }
    await cache.dbMigrated;
    return {
      query: (text, params = []) => cache.dbPool.query(text, params),
      transaction: async (fn) => {
        const client = await cache.dbPool.connect();
        try {
          await client.query('begin');
          const result = await fn({
            query: (text, params = []) => client.query(text, params)
          });
          await client.query('commit');
          return result;
        } catch (error) {
          await client.query('rollback');
          throw error;
        } finally {
          client.release();
        }
      }
    };
  }

  const building =
    process.env.npm_lifecycle_event === 'build' || process.env.NEXT_PHASE === 'phase-production-build';
  if (published && !building) {
    throw new Error('DATABASE_URL is not set: declare the database in cursor-app.json and publish again');
  }

  cache.dbLocal ??= startLocal().catch((error) => {
    cache.dbLocal = undefined;
    throw error;
  });
  const db = await cache.dbLocal;
  return {
    query: (text, params = []) => db.query(text, params),
    transaction: (fn) => db.transaction(async (tx) => fn({
      query: (text, params = []) => tx.query(text, params)
    }))
  };
}

export async function sql(text, params = []) {
  const client = await getClient();
  return (await client.query(text, params)).rows;
}

export async function one(text, params = []) {
  const rows = await sql(text, params);
  return rows[0] || null;
}

export async function withTransaction(fn) {
  const client = await getClient();
  return client.transaction(fn);
}

export async function initDb() {
  await sql('select 1 as ok');
  await getSecret();
}

export async function closeDb() {
  if (cache.dbLocal) {
    try {
      const db = await cache.dbLocal;
      await db.close();
    } catch {}
    cache.dbLocal = undefined;
  }
  if (cache.dbPool) {
    await cache.dbPool.end().catch(() => undefined);
    cache.dbPool = undefined;
    cache.dbMigrated = undefined;
  }
}

export function asBuffer(value) {
  if (!value) return Buffer.alloc(0);
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (typeof value === 'string') return Buffer.from(value, 'binary');
  return Buffer.from(value);
}

export function num(value) {
  return value == null ? null : Number(value);
}

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    locale: row.locale,
    theme: row.theme,
    reminderEnabled: Boolean(Number(row.reminder_enabled)),
    reminderDays: Number(row.reminder_days),
    hasPassword: Boolean(row.password_hash),
    googleLinked: Boolean(row.google_id),
    createdAt: num(row.created_at)
  };
}
