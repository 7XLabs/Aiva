// Postgres store — set DATABASE_URL and it is used automatically. Works with
// any Postgres (Neon, Supabase, RDS, docker compose). The table is created on
// first use, so there is no migration step.
import { AsyncLocalStorage } from "async_hooks";
import { seedBusinesses } from "../seed";
import type { Kind, StoreAdapter, StoredRecord } from "./types";

// The slice of `pg` we use, so tests can plug in an embedded Postgres.
export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>;
}
export interface PoolLike extends Queryable {
  connect(): Promise<Queryable & { release(): void }>;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS aiva_records (
     seq         BIGSERIAL,
     kind        TEXT NOT NULL,
     id          TEXT NOT NULL,
     business_id TEXT,
     data        JSONB NOT NULL,
     updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
     PRIMARY KEY (kind, id)
   )`,
  `CREATE INDEX IF NOT EXISTS aiva_records_by_business
     ON aiva_records (kind, business_id, seq)`,
];

const UPSERT = `INSERT INTO aiva_records (kind, id, business_id, data)
  VALUES ($1, $2, $3, $4)`;

export async function createPool(connectionString: string): Promise<PoolLike> {
  const { Pool } = await import("pg");
  return new Pool({ connectionString, max: Number(process.env.DATABASE_POOL_SIZE ?? 10) });
}

export function createPostgresStore(getPool: () => Promise<PoolLike>): StoreAdapter {
  // Inside withLock every query runs on the transaction's own connection.
  const tx = new AsyncLocalStorage<Queryable>();
  let ready: Promise<PoolLike> | null = null;

  function init(): Promise<PoolLike> {
    ready ??= (async () => {
      const pool = await getPool();
      const client = await pool.connect();
      try {
        // Several instances may boot at once; let one of them set up.
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtext('aiva:init'))");
        for (const sql of SCHEMA) await client.query(sql);
        const { rows } = await client.query(
          "SELECT 1 FROM aiva_records WHERE kind = 'business' LIMIT 1"
        );
        if (rows.length === 0) {
          for (const b of seedBusinesses) {
            await client.query(UPSERT, ["business", b.id, null, JSON.stringify(b)]);
          }
        }
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
      return pool;
    })().catch((err) => {
      ready = null; // retry on the next request instead of failing forever
      throw err;
    });
    return ready;
  }

  const db = async (): Promise<Queryable> => tx.getStore() ?? (await init());

  return {
    name: "postgres",

    async list<T extends StoredRecord>(kind: Kind, businessId?: string) {
      const { rows } = businessId
        ? await (await db()).query(
            "SELECT data FROM aiva_records WHERE kind = $1 AND business_id = $2 ORDER BY seq",
            [kind, businessId]
          )
        : await (await db()).query(
            "SELECT data FROM aiva_records WHERE kind = $1 ORDER BY seq",
            [kind]
          );
      return rows.map((r) => r.data as T);
    },

    async get<T extends StoredRecord>(kind: Kind, id: string) {
      const { rows } = await (await db()).query(
        "SELECT data FROM aiva_records WHERE kind = $1 AND id = $2",
        [kind, id]
      );
      return rows[0]?.data as T | undefined;
    },

    async put<T extends StoredRecord>(kind: Kind, record: T) {
      await (await db()).query(
        `${UPSERT} ON CONFLICT (kind, id) DO UPDATE
           SET data = EXCLUDED.data, business_id = EXCLUDED.business_id, updated_at = now()`,
        [kind, record.id, record.businessId ?? null, JSON.stringify(record)]
      );
      return record;
    },

    async withLock<T>(key: string, fn: () => Promise<T>) {
      const current = tx.getStore();
      if (current) {
        // Already in a transaction: take the extra lock on the same one.
        await current.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
        return fn();
      }
      const client = await (await init()).connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
        const result = await tx.run(client, fn);
        await client.query("COMMIT");
        return result;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
  };
}
