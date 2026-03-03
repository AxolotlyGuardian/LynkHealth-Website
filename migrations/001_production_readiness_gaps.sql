-- =============================================================================
-- LynkHealth Production-Readiness Migration
-- Migration: 001_production_readiness_gaps.sql
-- Generated: 2026-03-03
--
-- This migration adds all tables and columns introduced by the production-
-- readiness gap remediation sprint. It is safe to run against an existing
-- production database — every statement uses IF NOT EXISTS / IF NOT EXISTS
-- guards so it will not fail if a table or column already exists.
--
-- HOW TO RUN:
--   psql "$DATABASE_URL" -f migrations/001_production_readiness_gaps.sql
--
-- TABLES ADDED:
--   1. user_mfa_config          — per-user TOTP MFA configuration
--   2. mfa_pending_sessions     — short-lived MFA challenge tokens
--   3. eligibility_imports      — CSV bulk eligibility import tracking
--   4. patient_consents         — e-signature consent records
--   5. scheduler_log            — automated background job audit trail
--
-- COLUMNS ADDED:
--   None (all new data is in new tables)
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. user_mfa_config
--    Stores per-user TOTP secrets and backup codes.
--    totpSecret is AES-256-GCM encrypted before storage.
--    backupCodes is a JSON array of bcrypt-hashed single-use codes.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_mfa_config (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL UNIQUE,
    totp_secret     TEXT    NOT NULL,
    backup_codes    TEXT    NOT NULL,
    is_enabled      INTEGER NOT NULL DEFAULT 0,
    enabled_at      TIMESTAMP,
    last_used_at    TIMESTAMP,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_mfa_config_user_id
    ON user_mfa_config (user_id);

-- ---------------------------------------------------------------------------
-- 2. mfa_pending_sessions
--    Tracks the two-step login flow. After password verification, a short-
--    lived challenge token is issued. The user must supply a valid TOTP code
--    within 5 minutes to receive a full session.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mfa_pending_sessions (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL,
    challenge_token TEXT    NOT NULL UNIQUE,
    expires_at      TIMESTAMP NOT NULL,
    ip_address      TEXT,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mfa_pending_sessions_token
    ON mfa_pending_sessions (challenge_token);

CREATE INDEX IF NOT EXISTS idx_mfa_pending_sessions_expires
    ON mfa_pending_sessions (expires_at);

-- ---------------------------------------------------------------------------
-- 3. eligibility_imports
--    Tracks CSV bulk eligibility import jobs. Each row represents one upload.
--    Detailed per-row errors are stored in error_details as JSON.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS eligibility_imports (
    id              SERIAL PRIMARY KEY,
    practice_id     INTEGER NOT NULL,
    uploaded_by     INTEGER NOT NULL,
    file_name       TEXT    NOT NULL,
    total_rows      INTEGER DEFAULT 0,
    eligible_count  INTEGER DEFAULT 0,
    duplicate_count INTEGER DEFAULT 0,
    error_count     INTEGER DEFAULT 0,
    status          TEXT    NOT NULL DEFAULT 'processing',
    error_details   TEXT,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    completed_at    TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_eligibility_imports_practice
    ON eligibility_imports (practice_id);

CREATE INDEX IF NOT EXISTS idx_eligibility_imports_status
    ON eligibility_imports (status);

-- ---------------------------------------------------------------------------
-- 4. patient_consents
--    Stores e-signature consent records for CCM/RPM enrollment.
--    signatureData holds a base64-encoded SVG/PNG of the drawn signature.
--    Supports verbal, electronic, and written consent methods.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS patient_consents (
    id              SERIAL PRIMARY KEY,
    patient_id      INTEGER NOT NULL,
    practice_id     INTEGER NOT NULL,
    consent_type    TEXT    NOT NULL DEFAULT 'ccm_enrollment',
    method          TEXT    NOT NULL DEFAULT 'verbal',
    signature_data  TEXT,
    signed_at       TIMESTAMP,
    signed_by_name  TEXT,
    witnessed_by    INTEGER,
    ip_address      TEXT,
    document_url    TEXT,
    notes           TEXT,
    is_active       INTEGER NOT NULL DEFAULT 1,
    revoked_at      TIMESTAMP,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patient_consents_patient
    ON patient_consents (patient_id);

CREATE INDEX IF NOT EXISTS idx_patient_consents_practice
    ON patient_consents (practice_id);

CREATE INDEX IF NOT EXISTS idx_patient_consents_active
    ON patient_consents (patient_id, is_active);

-- ---------------------------------------------------------------------------
-- 5. scheduler_log
--    Audit trail for all automated background jobs (nightly TC sync,
--    revenue sync, session cleanup, audit log retention).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scheduler_log (
    id          SERIAL PRIMARY KEY,
    job_name    TEXT      NOT NULL,
    status      TEXT      NOT NULL,
    details     TEXT,
    ran_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheduler_log_job_name
    ON scheduler_log (job_name);

CREATE INDEX IF NOT EXISTS idx_scheduler_log_ran_at
    ON scheduler_log (ran_at DESC);

-- ---------------------------------------------------------------------------
-- Verify migration
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'user_mfa_config',
        'mfa_pending_sessions',
        'eligibility_imports',
        'patient_consents',
        'scheduler_log'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables LOOP
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = tbl
        ) THEN
            RAISE EXCEPTION 'Migration verification failed: table % does not exist', tbl;
        END IF;
    END LOOP;
    RAISE NOTICE 'Migration 001 verified successfully — all 5 tables present';
END $$;

COMMIT;
