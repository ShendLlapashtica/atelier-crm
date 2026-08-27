-- Multi-tenant from day one: every row scoped by org_id, same pattern
-- Xapi's own unit_scans table already uses. One tenant per atelier;
-- placeholder org_id used until Shend supplies the real business identity,
-- at which point account ownership moves to the atelier's own name (a
-- non-negotiable carried over from the order-record proposal itself).
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  bride_name TEXT NOT NULL,
  contact TEXT,
  enquiry_channel TEXT,
  measurements TEXT,
  price TEXT,
  delivery_date TEXT,
  event_date TEXT,
  notes TEXT,
  photo_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_orders_org ON orders(org_id, created_at DESC);
