-- Call now: initial schema (Cloudflare D1 / SQLite).
-- All timestamps are milliseconds since the Unix epoch. Phone numbers are E.164.

CREATE TABLE settings (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  data        TEXT    NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE staff (
  id             TEXT PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'receptionist')),
  password_hash  TEXT NOT NULL,
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     INTEGER NOT NULL
);

CREATE TABLE login_attempts (
  key       TEXT PRIMARY KEY,
  count     INTEGER NOT NULL,
  first_at  INTEGER NOT NULL
);

CREATE TABLE leads (
  id                     TEXT PRIMARY KEY,
  phone                  TEXT NOT NULL,
  caller_name            TEXT NOT NULL,
  service                TEXT NOT NULL DEFAULT 'checkup',
  is_new_patient         INTEGER NOT NULL DEFAULT 1,
  status                 TEXT NOT NULL DEFAULT 'new',
  call_status            TEXT NOT NULL DEFAULT 'missed',
  sms_sent               INTEGER NOT NULL DEFAULT 0,
  sms_delivered          INTEGER NOT NULL DEFAULT 0,
  sms_timestamp          INTEGER,
  follow_up_due          INTEGER,
  followups_sent         INTEGER NOT NULL DEFAULT 0,
  assigned_staff         TEXT,
  notes                  TEXT NOT NULL DEFAULT '',
  opted_out              INTEGER NOT NULL DEFAULT 0,
  urgent                 INTEGER NOT NULL DEFAULT 0,
  booked_appointment_id  TEXT,
  conv_state             TEXT NOT NULL DEFAULT '{"stage":"greeted"}',
  created_at             INTEGER NOT NULL,
  updated_at             INTEGER NOT NULL
);
CREATE INDEX idx_leads_phone   ON leads (phone, updated_at DESC);
CREATE INDEX idx_leads_updated ON leads (updated_at DESC);

CREATE TABLE messages (
  id               TEXT PRIMARY KEY,
  lead_id          TEXT NOT NULL REFERENCES leads (id),
  sender           TEXT NOT NULL CHECK (sender IN ('ai', 'contact', 'staff')),
  body             TEXT NOT NULL,
  timestamp        INTEGER NOT NULL,
  twilio_sid       TEXT,
  delivery_status  TEXT
);
-- Twilio retries webhooks; the unique SID makes every inbound message idempotent.
CREATE UNIQUE INDEX idx_messages_sid  ON messages (twilio_sid) WHERE twilio_sid IS NOT NULL;
CREATE INDEX        idx_messages_lead ON messages (lead_id, timestamp);

CREATE TABLE calls (
  id               TEXT PRIMARY KEY,
  twilio_call_sid  TEXT UNIQUE,
  phone            TEXT NOT NULL,
  caller_name      TEXT NOT NULL,
  service          TEXT NOT NULL DEFAULT 'checkup',
  status           TEXT NOT NULL,
  lead_id          TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX idx_calls_created ON calls (created_at DESC);

CREATE TABLE appointments (
  id            TEXT PRIMARY KEY,
  lead_id       TEXT,
  patient_name  TEXT NOT NULL,
  service       TEXT NOT NULL,
  date          TEXT NOT NULL,
  time          TEXT NOT NULL,
  duration_min  INTEGER NOT NULL,
  buffer_min    INTEGER NOT NULL,
  source        TEXT NOT NULL,
  status        TEXT NOT NULL,
  approved_by   TEXT,
  notes         TEXT NOT NULL DEFAULT '',
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX idx_appointments_date ON appointments (date, time);
-- Two live bookings can never start at the same moment (guards against races).
CREATE UNIQUE INDEX idx_appointments_slot ON appointments (date, time) WHERE status != 'cancelled';

-- Numbers that must never be texted again (STOP etc.), independent of any lead.
CREATE TABLE opt_outs (
  phone       TEXT PRIMARY KEY,
  created_at  INTEGER NOT NULL
);

-- Who did what, for accountability when real patient data is involved.
CREATE TABLE audit_log (
  id          TEXT PRIMARY KEY,
  at          INTEGER NOT NULL,
  staff_id    TEXT,
  staff_name  TEXT,
  action      TEXT NOT NULL,
  target      TEXT,
  detail      TEXT
);
CREATE INDEX idx_audit_at ON audit_log (at DESC);
