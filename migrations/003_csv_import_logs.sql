-- Migration 003: Add csv_import_logs table for admin bulk import utility
-- Created: 2026-03-26

CREATE TABLE IF NOT EXISTS csv_import_logs (
  id SERIAL PRIMARY KEY,
  source_filename TEXT NOT NULL,
  import_type TEXT NOT NULL DEFAULT 'vitals',
  imported_by INTEGER NOT NULL,
  imported_by_name TEXT,
  rows_imported INTEGER NOT NULL DEFAULT 0,
  rows_skipped INTEGER NOT NULL DEFAULT 0,
  rows_errored INTEGER NOT NULL DEFAULT 0,
  error_details TEXT,
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_csv_import_logs_imported_by ON csv_import_logs(imported_by);
CREATE INDEX IF NOT EXISTS idx_csv_import_logs_created_at ON csv_import_logs(created_at DESC);
