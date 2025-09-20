-- R2 Drive initial schema

CREATE TABLE IF NOT EXISTS buckets (
  id TEXT PRIMARY KEY,
  label TEXT,
  name TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  access_key TEXT NOT NULL,
  secret_key TEXT NOT NULL,
  region TEXT NOT NULL,
  bucket_visibility TEXT NOT NULL DEFAULT 'private',
  bucket_url TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_buckets_name ON buckets(name);

