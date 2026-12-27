-- Additive only. Compatible with the media deletion queue schema used by earlier local work.
CREATE TABLE IF NOT EXISTS media_deletion_queue (
  id TEXT PRIMARY KEY,
  object_key TEXT NOT NULL UNIQUE,
  media_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending','failed','complete')) DEFAULT 'pending',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_deletion_queue_due ON media_deletion_queue(status,next_attempt_at);
