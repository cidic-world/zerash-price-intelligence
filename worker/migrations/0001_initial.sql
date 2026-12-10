PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_uid TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  uid TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('owner','admin','member')),
  status TEXT NOT NULL CHECK(status IN ('active','suspended')), created_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id,uid)
);
CREATE TABLE IF NOT EXISTS stores (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK(platform IN ('shopify','woocommerce')), store_url TEXT NOT NULL,
  credential_iv TEXT, credential_ciphertext TEXT, key_version INTEGER,
  status TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS recommendations (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  product_ref TEXT NOT NULL, currency TEXT NOT NULL, current_price REAL NOT NULL,
  proposed_price REAL NOT NULL, cost REAL NOT NULL, min_margin REAL NOT NULL,
  max_change_pct REAL NOT NULL, rationale TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending_approval','approved','rejected','expired')),
  created_by TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
  decided_at TEXT, decided_by TEXT
);
CREATE INDEX IF NOT EXISTS recommendations_workspace_status ON recommendations(workspace_id,status,created_at);
CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  recommendation_id TEXT NOT NULL REFERENCES recommendations(id), actor_uid TEXT NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN ('approved','rejected')),
  approved_price REAL, currency TEXT NOT NULL, created_at TEXT NOT NULL,
  UNIQUE(recommendation_id)
);
CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_uid TEXT, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
  before_json TEXT, after_json TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_workspace_created ON audit_events(workspace_id,created_at);
