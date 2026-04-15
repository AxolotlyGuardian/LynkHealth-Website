-- Migration: Add patient portal tables
-- Supports magic link authentication, portal sessions, and patient-shared documents

-- Magic link tokens for passwordless patient authentication
CREATE TABLE IF NOT EXISTS patient_portal_magic_links (
  id SERIAL PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  practice_id INTEGER NOT NULL,
  token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  used_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_magic_links_token ON patient_portal_magic_links(token) WHERE used = FALSE;
CREATE INDEX IF NOT EXISTS idx_magic_links_patient ON patient_portal_magic_links(patient_id);

-- Add shared_with_patient column to patient_documents if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'patient_documents' AND column_name = 'shared_with_patient'
  ) THEN
    ALTER TABLE patient_documents ADD COLUMN shared_with_patient BOOLEAN NOT NULL DEFAULT FALSE;
  END IF;
END $$;

-- Cleanup: auto-delete expired magic links (run via scheduler)
-- DELETE FROM patient_portal_magic_links WHERE expires_at < NOW() - INTERVAL '1 day';

COMMENT ON TABLE patient_portal_magic_links IS 'One-time magic link tokens for patient portal authentication. Tokens expire after 15 minutes.';
COMMENT ON TABLE patient_portal_sessions IS 'Active patient portal sessions. Sessions expire after 24 hours or 30 minutes of inactivity.';
