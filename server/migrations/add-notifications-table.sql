-- Migration: Add notifications table for real-time notification persistence
-- This table stores notifications for offline delivery and history.
-- Real-time delivery is handled by WebSocket; this is the persistence layer.

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  category VARCHAR(50) NOT NULL DEFAULT 'system',
  priority VARCHAR(20) NOT NULL DEFAULT 'normal',
  action_url VARCHAR(500),
  resource_type VARCHAR(100),
  resource_id VARCHAR(100),
  metadata JSONB,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, read) WHERE read = FALSE;
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_category ON notifications(category);

-- Retention: auto-delete notifications older than 90 days (run via scheduler)
-- DELETE FROM notifications WHERE created_at < NOW() - INTERVAL '90 days';

COMMENT ON TABLE notifications IS 'Persistent storage for in-app notifications. Real-time delivery via WebSocket.';
COMMENT ON COLUMN notifications.category IS 'Notification category: task, patient, care_plan, rpm, communication, billing, system, compliance';
COMMENT ON COLUMN notifications.priority IS 'Priority level: low, normal, high, urgent';
COMMENT ON COLUMN notifications.action_url IS 'Client-side URL to navigate to when notification is clicked. No PHI.';
COMMENT ON COLUMN notifications.metadata IS 'Additional metadata as JSON. Must not contain PHI.';
