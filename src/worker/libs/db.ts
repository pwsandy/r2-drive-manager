import type { Bindings } from "../types"

export const CREATE_BUCKETS_SQL =
  "CREATE TABLE IF NOT EXISTS buckets (" +
  "id TEXT PRIMARY KEY, " +
  "label TEXT, " +
  "name TEXT NOT NULL, " +
  "endpoint TEXT NOT NULL, " +
  "access_key TEXT NOT NULL, " +
  "secret_key TEXT NOT NULL, " +
  "region TEXT NOT NULL, " +
  "bucket_visibility TEXT NOT NULL DEFAULT 'private', " +
  "bucket_url TEXT, " +
  "created_at TEXT NOT NULL" +
  ");"

export function getDB(c: { env: Bindings }): D1Database | null {
  return (c.env.DB as D1Database | undefined) ?? null
}

export async function ensureBucketsTable(db: D1Database): Promise<void> {
  await db.exec(CREATE_BUCKETS_SQL)
}
