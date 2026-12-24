import { DatabaseSync } from 'node:sqlite';
import { DomainError, TABLE_NAMES, V1_TABLES, V2_TABLES, type Store, type TableName, type Tables } from '@mooves/core';

/**
 * node:sqlite implementation of the core Store port.
 * v0 keeps each aggregate as a JSON document per row with real unique indexes on the
 * fields the domain treats as unique. See MOOVES_DATABASE_ARCHITECTURE.md for the
 * relational Postgres target and the migration path.
 */
export const MIGRATIONS: { id: number; name: string; sql: string }[] = [
  {
    id: 1,
    name: 'documents_and_auth',
    sql: [
      ...V1_TABLES.map((t) => `CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK (json_valid(data)))`),
      `CREATE UNIQUE INDEX IF NOT EXISTS users_email_uq ON users (json_extract(data, '$.email'))`,
      `CREATE UNIQUE INDEX IF NOT EXISTS journal_source_uq ON journal (json_extract(data, '$.source'), json_extract(data, '$.sourceId'))`,
      `CREATE INDEX IF NOT EXISTS jobs_state_ix ON jobs (json_extract(data, '$.state'))`,
      `CREATE INDEX IF NOT EXISTS job_events_job_ix ON jobEvents (json_extract(data, '$.jobId'))`,
      // Ledger and audit rows are append-only: block UPDATE and DELETE at the database.
      `CREATE TRIGGER IF NOT EXISTS journal_immutable_u BEFORE UPDATE ON journal BEGIN SELECT RAISE(ABORT, 'journal entries are immutable'); END`,
      `CREATE TRIGGER IF NOT EXISTS journal_immutable_d BEFORE DELETE ON journal BEGIN SELECT RAISE(ABORT, 'journal entries are immutable'); END`,
      `CREATE TRIGGER IF NOT EXISTS audit_immutable_u BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit records are immutable'); END`,
      `CREATE TRIGGER IF NOT EXISTS audit_immutable_d BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit records are immutable'); END`,
      `CREATE TABLE IF NOT EXISTS credentials (user_id TEXT PRIMARY KEY, password_hash TEXT NOT NULL, created_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT)`,
      `CREATE INDEX IF NOT EXISTS sessions_user_ix ON sessions (user_id)`,
    ].join(';\n'),
  },
  {
    id: 2,
    name: 'accounts_support_marketplace_business',
    sql: [
      ...V2_TABLES.map((t) => `CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK (json_valid(data)))`),
      `CREATE UNIQUE INDEX IF NOT EXISTS api_keys_hash_uq ON apiKeys (json_extract(data, '$.hash'))`,
      `CREATE UNIQUE INDEX IF NOT EXISTS members_uq ON members (json_extract(data, '$.businessId'), json_extract(data, '$.email'))`,
      `CREATE UNIQUE INDEX IF NOT EXISTS pricing_version_uq ON pricingVersions (json_extract(data, '$.version'))`,
      `CREATE INDEX IF NOT EXISTS messages_job_ix ON messages (json_extract(data, '$.jobId'))`,
      `CREATE INDEX IF NOT EXISTS notifications_user_ix ON notifications (json_extract(data, '$.userId'))`,
      `CREATE INDEX IF NOT EXISTS deliveries_due_ix ON webhookDeliveries (json_extract(data, '$.state'), json_extract(data, '$.nextAttemptAt'))`,
      // Published rate cards are history: a quote must always be able to point back at the version it used.
      `CREATE TRIGGER IF NOT EXISTS pricing_immutable_u BEFORE UPDATE ON pricingVersions BEGIN SELECT RAISE(ABORT, 'rate card versions are immutable'); END`,
      `CREATE TRIGGER IF NOT EXISTS pricing_immutable_d BEFORE DELETE ON pricingVersions BEGIN SELECT RAISE(ABORT, 'rate card versions are immutable'); END`,
    ].join(';\n'),
  },
];

export const openDatabase = (file: string) => {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
  const applied = new Set((db.prepare('SELECT id FROM schema_migrations').all() as { id: number }[]).map((r) => r.id));
  for (const m of MIGRATIONS) {
    if (applied.has(m.id)) continue;
    db.exec('BEGIN');
    try {
      db.exec(m.sql);
      db.prepare('INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)').run(m.id, m.name, new Date().toISOString());
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  return db;
};

const assertTable = (t: string): TableName => {
  if (!(TABLE_NAMES as string[]).includes(t)) throw new Error(`Unknown table ${t}`);
  return t as TableName;
};

export const createSqliteStore = (db: DatabaseSync): Store => {
  let depth = 0;
  const mapConstraint = (err: unknown): never => {
    const msg = String((err as Error).message ?? err);
    if (msg.includes('UNIQUE')) throw new DomainError('CONFLICT', 'That record already exists.');
    throw err;
  };
  return {
    get<T extends TableName>(table: T, id: string) {
      const row = db.prepare(`SELECT data FROM ${assertTable(table)} WHERE id = ?`).get(id) as { data: string } | undefined;
      return row ? (JSON.parse(row.data) as Tables[T]) : undefined;
    },
    list<T extends TableName>(table: T, where?: (row: Tables[T]) => boolean) {
      const rows = (db.prepare(`SELECT data FROM ${assertTable(table)}`).all() as { data: string }[]).map((r) => JSON.parse(r.data) as Tables[T]);
      return where ? rows.filter(where) : rows;
    },
    insert(table, row) {
      try {
        db.prepare(`INSERT INTO ${assertTable(table)} (id, data) VALUES (?, ?)`).run(row.id, JSON.stringify(row));
      } catch (err) {
        mapConstraint(err);
      }
    },
    update(table, row) {
      const r = db.prepare(`UPDATE ${assertTable(table)} SET data = ? WHERE id = ?`).run(JSON.stringify(row), row.id);
      if (r.changes === 0) throw new DomainError('NOT_FOUND', `${table} ${row.id} not found`);
    },
    remove(table, id) {
      db.prepare(`DELETE FROM ${assertTable(table)} WHERE id = ?`).run(id);
    },
    transaction(fn) {
      const sp = `sp_${depth}`;
      if (depth === 0) db.exec('BEGIN IMMEDIATE');
      else db.exec(`SAVEPOINT ${sp}`);
      depth++;
      try {
        const result = fn();
        depth--;
        db.exec(depth === 0 ? 'COMMIT' : `RELEASE ${sp}`);
        return result;
      } catch (err) {
        depth--;
        db.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
        throw err;
      }
    },
  };
};
