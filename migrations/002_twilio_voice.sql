-- Twilio Voice Integration: Clinic Phone Config, Voice Call Logs, Call Schedules
-- Migration: 002_twilio_voice.sql

-- Clinic Phone Configuration: maps each clinic to its Twilio number
CREATE TABLE IF NOT EXISTS clinic_phone_config (
  id SERIAL PRIMARY KEY,
  clinic_id INTEGER NOT NULL,
  twilio_phone_number TEXT NOT NULL,
  twilio_phone_sid TEXT,
  cnam_display_name TEXT,
  cnam_registered BOOLEAN DEFAULT FALSE,
  phone_label TEXT DEFAULT 'Main Outreach Line',
  is_default_outbound BOOLEAN DEFAULT TRUE,
  inbound_routing TEXT NOT NULL DEFAULT 'ring_assigned_user',
  inbound_ring_group JSONB,
  voicemail_greeting_url TEXT,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clinic_phone_config_clinic_id ON clinic_phone_config(clinic_id);
CREATE INDEX IF NOT EXISTS idx_clinic_phone_config_twilio_number ON clinic_phone_config(twilio_phone_number);

-- Voice Call Logs: tracks all Twilio voice calls (outbound + inbound)
CREATE TABLE IF NOT EXISTS voice_call_logs (
  id SERIAL PRIMARY KEY,
  twilio_call_sid TEXT UNIQUE,
  patient_id INTEGER,
  clinic_id INTEGER NOT NULL,
  caller_user_id INTEGER,
  from_number TEXT NOT NULL,
  to_number TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'outbound',
  call_type TEXT,
  purpose TEXT,
  program TEXT,
  status TEXT NOT NULL DEFAULT 'initiated',
  outcome TEXT,
  duration_seconds INTEGER,
  notes TEXT,
  started_at TIMESTAMP,
  ended_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_voice_call_logs_clinic_id ON voice_call_logs(clinic_id);
CREATE INDEX IF NOT EXISTS idx_voice_call_logs_patient_id ON voice_call_logs(patient_id);
CREATE INDEX IF NOT EXISTS idx_voice_call_logs_caller_user_id ON voice_call_logs(caller_user_id);
CREATE INDEX IF NOT EXISTS idx_voice_call_logs_twilio_call_sid ON voice_call_logs(twilio_call_sid);
CREATE INDEX IF NOT EXISTS idx_voice_call_logs_direction ON voice_call_logs(direction);
CREATE INDEX IF NOT EXISTS idx_voice_call_logs_status ON voice_call_logs(status);
CREATE INDEX IF NOT EXISTS idx_voice_call_logs_started_at ON voice_call_logs(started_at);

-- Voice Call Schedules: follow-up attempt scheduling
CREATE TABLE IF NOT EXISTS voice_call_schedules (
  id SERIAL PRIMARY KEY,
  patient_id INTEGER NOT NULL,
  clinic_id INTEGER NOT NULL,
  assigned_to INTEGER NOT NULL,
  scheduled_date DATE NOT NULL,
  scheduled_time TEXT,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'scheduled',
  related_call_log_id INTEGER,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_voice_call_schedules_patient_id ON voice_call_schedules(patient_id);
CREATE INDEX IF NOT EXISTS idx_voice_call_schedules_clinic_id ON voice_call_schedules(clinic_id);
CREATE INDEX IF NOT EXISTS idx_voice_call_schedules_assigned_to ON voice_call_schedules(assigned_to);
CREATE INDEX IF NOT EXISTS idx_voice_call_schedules_scheduled_date ON voice_call_schedules(scheduled_date);
CREATE INDEX IF NOT EXISTS idx_voice_call_schedules_status ON voice_call_schedules(status);
