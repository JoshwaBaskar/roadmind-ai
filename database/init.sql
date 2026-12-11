-- RoadMind PostgreSQL + PostGIS Spatial Database Schema
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(32) NOT NULL CHECK (role IN ('ADMIN', 'INSPECTOR', 'CITIZEN')),
  phone VARCHAR(40) DEFAULT '',
  department VARCHAR(150) DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

CREATE TABLE IF NOT EXISTS dataset_versions (
  id SERIAL PRIMARY KEY,
  version_tag VARCHAR(64) UNIQUE NOT NULL,
  description TEXT NOT NULL,
  sample_count INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  status VARCHAR(32) NOT NULL DEFAULT 'READY' CHECK (status IN ('DRAFT', 'READY', 'ARCHIVED')),
  manifest_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_model_versions (
  id SERIAL PRIMARY KEY,
  version_tag VARCHAR(64) UNIQUE NOT NULL,
  architecture VARCHAR(120) NOT NULL,
  dataset_version_id INTEGER REFERENCES dataset_versions(id),
  status VARCHAR(32) NOT NULL DEFAULT 'CANDIDATE' CHECK (status IN ('CANDIDATE', 'APPROVED', 'ACTIVE', 'REJECTED', 'ARCHIVED')),
  precision_score DOUBLE PRECISION,
  recall_score DOUBLE PRECISION,
  map50_score DOUBLE PRECISION,
  inspector_agreement_rate DOUBLE PRECISION,
  notes TEXT DEFAULT '',
  approved_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS road_reports (
  id SERIAL PRIMARY KEY,
  tracking_code VARCHAR(40) UNIQUE NOT NULL,
  citizen_id INTEGER NOT NULL REFERENCES users(id),
  assigned_inspector_id INTEGER REFERENCES users(id),
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  damage_type VARCHAR(64) NOT NULL,
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  status VARCHAR(32) NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN (
    'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'REPAIR_ASSIGNED',
    'IN_REPAIR', 'REPAIRED', 'CLOSED', 'DUPLICATE', 'REJECTED'
  )),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  location GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
  ) STORED,
  address VARCHAR(255) DEFAULT '',
  road_name VARCHAR(150) DEFAULT '',
  formatted_address TEXT DEFAULT '',
  street_name VARCHAR(180) DEFAULT '',
  locality VARCHAR(150) DEFAULT '',
  city VARCHAR(120) DEFAULT '',
  taluk VARCHAR(120) DEFAULT '',
  district VARCHAR(120) DEFAULT '',
  state VARCHAR(120) DEFAULT '',
  pin_code VARCHAR(16) DEFAULT '',
  country VARCHAR(64) NOT NULL DEFAULT 'India',
  location_source VARCHAR(16) NOT NULL DEFAULT 'GPS' CHECK (location_source IN ('GPS', 'MANUAL')),
  location_accuracy_meters DOUBLE PRECISION,
  horizontal_accuracy_meters DOUBLE PRECISION,
  location_timestamp TIMESTAMPTZ,
  original_gps_latitude DOUBLE PRECISION,
  original_gps_longitude DOUBLE PRECISION,
  original_gps_accuracy_meters DOUBLE PRECISION,
  original_gps_timestamp TIMESTAMPTZ,
  location_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  image_url TEXT NOT NULL,
  is_potential_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
  duplicate_of_report_id INTEGER REFERENCES road_reports(id),
  duplicate_score DOUBLE PRECISION DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_location_gist ON road_reports USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_reports_status ON road_reports(status);
CREATE INDEX IF NOT EXISTS idx_reports_severity ON road_reports(severity);

CREATE TABLE IF NOT EXISTS report_images (
  id SERIAL PRIMARY KEY,
  report_id INTEGER NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
  uploader_id INTEGER NOT NULL REFERENCES users(id),
  image_type VARCHAR(32) NOT NULL CHECK (image_type IN ('REPORT', 'INSPECTION', 'BEFORE_REPAIR', 'AFTER_REPAIR')),
  image_url TEXT NOT NULL,
  sha256_hash VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS damage_detections (
  id SERIAL PRIMARY KEY,
  report_id INTEGER NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
  model_version_id INTEGER REFERENCES ai_model_versions(id),
  inference_mode VARCHAR(32) NOT NULL CHECK (inference_mode IN ('YOLO_PYTORCH', 'GEMINI_VISION', 'DEMO_MODE')),
  primary_damage_type VARCHAR(64) NOT NULL,
  estimated_severity VARCHAR(16) NOT NULL CHECK (estimated_severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  confidence_score DOUBLE PRECISION NOT NULL,
  summary TEXT NOT NULL,
  bboxes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inspections (
  id SERIAL PRIMARY KEY,
  report_id INTEGER NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
  inspector_id INTEGER NOT NULL REFERENCES users(id),
  verified_damage_type VARCHAR(64) NOT NULL,
  verified_severity VARCHAR(16) NOT NULL CHECK (verified_severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  status_decision VARCHAR(32) NOT NULL,
  notes TEXT DEFAULT '',
  ai_agreement BOOLEAN NOT NULL DEFAULT TRUE,
  inspection_image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS repair_tasks (
  id SERIAL PRIMARY KEY,
  report_id INTEGER NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
  assigned_by INTEGER NOT NULL REFERENCES users(id),
  crew_name VARCHAR(150) NOT NULL,
  priority VARCHAR(16) NOT NULL CHECK (priority IN ('URGENT', 'HIGH', 'NORMAL', 'LOW')),
  status VARCHAR(32) NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'VERIFIED')),
  estimated_cost NUMERIC(10, 2) DEFAULT 0,
  actual_cost NUMERIC(10, 2) DEFAULT 0,
  scheduled_date DATE,
  completed_date DATE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS repair_evidence (
  id SERIAL PRIMARY KEY,
  repair_task_id INTEGER NOT NULL REFERENCES repair_tasks(id) ON DELETE CASCADE,
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  evidence_type VARCHAR(16) NOT NULL CHECK (evidence_type IN ('BEFORE', 'AFTER')),
  image_url TEXT NOT NULL,
  caption TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_feedback (
  id SERIAL PRIMARY KEY,
  report_id INTEGER NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
  detection_id INTEGER REFERENCES damage_detections(id) ON DELETE SET NULL,
  inspector_id INTEGER NOT NULL REFERENCES users(id),
  predicted_type VARCHAR(64) NOT NULL,
  corrected_type VARCHAR(64) NOT NULL,
  predicted_severity VARCHAR(16) NOT NULL,
  corrected_severity VARCHAR(16) NOT NULL,
  corrected_bboxes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  feedback_notes TEXT DEFAULT '',
  included_in_dataset_id INTEGER REFERENCES dataset_versions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  related_report_id INTEGER REFERENCES road_reports(id) ON DELETE SET NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  actor_id INTEGER REFERENCES users(id),
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id INTEGER,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
