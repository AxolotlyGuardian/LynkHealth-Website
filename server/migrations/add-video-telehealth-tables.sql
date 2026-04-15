-- Video Telehealth Tables Migration
-- Supports HIPAA-compliant video visits with waiting rooms,
-- in-call chat, participant tracking, and visit documentation.

-- Video Rooms (one per telehealth session)
CREATE TABLE IF NOT EXISTS video_rooms (
  id SERIAL PRIMARY KEY,
  room_sid TEXT NOT NULL UNIQUE,
  room_name TEXT NOT NULL UNIQUE,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  provider_id INTEGER NOT NULL REFERENCES users(id),
  appointment_id INTEGER REFERENCES tc_appointments(id),
  encounter_id INTEGER REFERENCES patient_encounters(id),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'in_progress', 'completed', 'cancelled')),
  scheduled_at TIMESTAMP,
  started_at TIMESTAMP,
  ended_at TIMESTAMP,
  duration INTEGER, -- seconds
  recording_enabled BOOLEAN DEFAULT TRUE,
  recording_sid TEXT,
  recording_url TEXT,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_video_rooms_patient ON video_rooms(patient_id);
CREATE INDEX idx_video_rooms_provider ON video_rooms(provider_id);
CREATE INDEX idx_video_rooms_status ON video_rooms(status);
CREATE INDEX idx_video_rooms_created ON video_rooms(created_at);

-- Waiting Room Queue
CREATE TABLE IF NOT EXISTS video_waiting_room (
  id SERIAL PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES video_rooms(id),
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  patient_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'admitted', 'left')),
  position INTEGER NOT NULL DEFAULT 1,
  joined_at TIMESTAMP DEFAULT NOW() NOT NULL,
  UNIQUE(room_id, patient_id)
);

CREATE INDEX idx_video_waiting_room ON video_waiting_room(room_id, status);

-- Participant Tracking
CREATE TABLE IF NOT EXISTS video_participants (
  id SERIAL PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES video_rooms(id),
  user_id INTEGER NOT NULL,
  user_type TEXT NOT NULL CHECK (user_type IN ('provider', 'patient', 'care_manager')),
  display_name TEXT NOT NULL,
  joined_at TIMESTAMP DEFAULT NOW() NOT NULL,
  left_at TIMESTAMP,
  connection_quality TEXT
);

CREATE INDEX idx_video_participants_room ON video_participants(room_id);

-- In-Call Chat Messages
CREATE TABLE IF NOT EXISTS video_chat_messages (
  id SERIAL PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES video_rooms(id),
  sender_id INTEGER NOT NULL,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('provider', 'patient')),
  sender_name TEXT NOT NULL,
  message TEXT NOT NULL,
  sent_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_video_chat_room ON video_chat_messages(room_id);

-- Visit Notes (SOAP format)
CREATE TABLE IF NOT EXISTS video_visit_notes (
  id SERIAL PRIMARY KEY,
  room_id INTEGER NOT NULL UNIQUE REFERENCES video_rooms(id),
  chief_complaint TEXT,
  subjective TEXT,
  objective TEXT,
  assessment TEXT,
  plan TEXT,
  icd_codes JSONB DEFAULT '[]',
  cpt_codes JSONB DEFAULT '[]',
  follow_up_date TEXT,
  follow_up_notes TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

-- Health Education Tables (for the education feature)
CREATE TABLE IF NOT EXISTS education_content (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  content_type TEXT NOT NULL CHECK (content_type IN ('article', 'video', 'infographic', 'checklist', 'faq')),
  category TEXT NOT NULL,
  body TEXT,
  external_url TEXT,
  thumbnail_url TEXT,
  estimated_minutes INTEGER,
  difficulty_level TEXT DEFAULT 'beginner' CHECK (difficulty_level IN ('beginner', 'intermediate', 'advanced')),
  conditions JSONB DEFAULT '[]',
  program_types JSONB DEFAULT '[]',
  tags JSONB DEFAULT '[]',
  status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_education_content_status ON education_content(status);
CREATE INDEX idx_education_content_category ON education_content(category);

CREATE TABLE IF NOT EXISTS education_assignments (
  id SERIAL PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  content_id INTEGER NOT NULL REFERENCES education_content(id),
  assigned_by INTEGER REFERENCES users(id),
  status TEXT DEFAULT 'assigned' CHECK (status IN ('assigned', 'in_progress', 'completed')),
  due_date TEXT,
  notes TEXT,
  assigned_at TIMESTAMP DEFAULT NOW() NOT NULL,
  completed_at TIMESTAMP,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_education_assignments_patient ON education_assignments(patient_id);

CREATE TABLE IF NOT EXISTS education_progress (
  id SERIAL PRIMARY KEY,
  content_id INTEGER NOT NULL REFERENCES education_content(id),
  patient_id INTEGER,
  event_type TEXT NOT NULL CHECK (event_type IN ('viewed', 'started', 'completed', 'bookmarked')),
  progress_percent INTEGER DEFAULT 0,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_education_progress_content ON education_progress(content_id);
CREATE INDEX idx_education_progress_patient ON education_progress(patient_id);
