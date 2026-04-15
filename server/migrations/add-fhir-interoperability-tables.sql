-- FHIR Interoperability Tables Migration
-- Supports FHIR R4 API access, ADT feed processing,
-- and integration management.

-- FHIR API Keys (for external system authentication)
CREATE TABLE IF NOT EXISTS fhir_api_keys (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  organization_id INTEGER NOT NULL REFERENCES organizations(id),
  key_hash TEXT NOT NULL UNIQUE,
  scopes JSONB DEFAULT '["read"]',
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  expires_at TIMESTAMP,
  last_used_at TIMESTAMP
);

CREATE INDEX idx_fhir_api_keys_hash ON fhir_api_keys(key_hash);
CREATE INDEX idx_fhir_api_keys_org ON fhir_api_keys(organization_id);

-- ADT Messages (incoming hospital events)
CREATE TABLE IF NOT EXISTS adt_messages (
  id SERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,
  message_id TEXT NOT NULL,
  sending_facility TEXT NOT NULL,
  patient_mrn TEXT,
  patient_name TEXT,
  patient_dob TEXT,
  matched_patient_id INTEGER REFERENCES patients(id),
  raw_message TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'processed', 'unmatched', 'error')),
  error_message TEXT,
  received_at TIMESTAMP DEFAULT NOW() NOT NULL,
  processed_at TIMESTAMP
);

CREATE INDEX idx_adt_messages_status ON adt_messages(status);
CREATE INDEX idx_adt_messages_facility ON adt_messages(sending_facility);
CREATE INDEX idx_adt_messages_patient ON adt_messages(matched_patient_id);
CREATE INDEX idx_adt_messages_received ON adt_messages(received_at);
CREATE INDEX idx_adt_messages_event ON adt_messages(event_type);

-- Care Alerts (generated from ADT events and other triggers)
CREATE TABLE IF NOT EXISTS care_alerts (
  id SERIAL PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  alert_type TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  message TEXT NOT NULL,
  source TEXT,
  source_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'acknowledged', 'resolved', 'dismissed')),
  acknowledged_by INTEGER REFERENCES users(id),
  acknowledged_at TIMESTAMP,
  resolved_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_care_alerts_patient ON care_alerts(patient_id);
CREATE INDEX idx_care_alerts_status ON care_alerts(status);
CREATE INDEX idx_care_alerts_priority ON care_alerts(priority);

-- FHIR Integrations (configured connections to external systems)
CREATE TABLE IF NOT EXISTS fhir_integrations (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  facility_name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('adt_feed', 'fhir_api', 'hl7v2')),
  endpoint_url TEXT,
  auth_type TEXT CHECK (auth_type IN ('bearer', 'basic', 'oauth2', 'webhook_secret')),
  is_active BOOLEAN DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

-- FHIR Audit Log (separate from main audit for FHIR-specific tracking)
CREATE TABLE IF NOT EXISTS fhir_access_log (
  id SERIAL PRIMARY KEY,
  api_key_id INTEGER REFERENCES fhir_api_keys(id),
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('read', 'search', 'create', 'update', 'delete')),
  request_url TEXT,
  response_status INTEGER,
  ip_address TEXT,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_fhir_access_log_key ON fhir_access_log(api_key_id);
CREATE INDEX idx_fhir_access_log_created ON fhir_access_log(created_at);
