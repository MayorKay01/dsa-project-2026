CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'attendee'
    CHECK (role IN ('attendee', 'organizer', 'staff'))
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  city TEXT NOT NULL CHECK (length(trim(city)) > 0),
  venue TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published')),
  organizer_id TEXT NOT NULL,
  FOREIGN KEY (organizer_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS ticket_tiers (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  price_cents INTEGER NOT NULL
    CHECK (typeof(price_cents) = 'integer' AND price_cents >= 0),
  capacity INTEGER NOT NULL
    CHECK (typeof(capacity) = 'integer' AND capacity >= 1),
  sold INTEGER NOT NULL DEFAULT 0
    CHECK (typeof(sold) = 'integer' AND sold >= 0 AND sold <= capacity),
  FOREIGN KEY (event_id) REFERENCES events(id)
    ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  tier_id TEXT NOT NULL,
  customer TEXT NOT NULL,
  quantity INTEGER NOT NULL
    CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 10),
  total_cents INTEGER NOT NULL
    CHECK (typeof(total_cents) = 'integer' AND total_cents >= 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'cancelled')),
  created_at INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL DEFAULT 0,
  refund_cents INTEGER,
    refund_reference TEXT,
  refund_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (refund_status IN ('not_required', 'pending', 'succeeded', 'failed')),   
  cancelled_at INTEGER,
  cancellation_reason TEXT,
  checked_in_at INTEGER,
  waitlist_handoff_status TEXT NOT NULL DEFAULT 'completed'
    CHECK (waitlist_handoff_status IN ('pending', 'completed')),
  FOREIGN KEY (tier_id) REFERENCES ticket_tiers(id),
  FOREIGN KEY (customer) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_ticket_tiers_event_id
  ON ticket_tiers(event_id);

CREATE INDEX IF NOT EXISTS idx_bookings_tier_id
  ON bookings(tier_id);

CREATE INDEX IF NOT EXISTS idx_bookings_customer
  ON bookings(customer);

CREATE INDEX IF NOT EXISTS idx_events_organizer_id
  ON events(organizer_id);

  CREATE TABLE IF NOT EXISTS waitlist_entries (
  id TEXT PRIMARY KEY,
  tier_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  quantity INTEGER NOT NULL
    CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 10),
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'offered', 'accepted', 'expired')),
  created_at INTEGER NOT NULL,
  offer_expires_at INTEGER,
  handoff_status TEXT NOT NULL DEFAULT 'completed'
    CHECK (handoff_status IN ('pending', 'completed')),
  FOREIGN KEY (tier_id) REFERENCES ticket_tiers(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_active_user
  ON waitlist_entries(tier_id, user_id)
  WHERE status IN ('waiting', 'offered');

CREATE INDEX IF NOT EXISTS idx_waitlist_queue
  ON waitlist_entries(tier_id, status, created_at);
