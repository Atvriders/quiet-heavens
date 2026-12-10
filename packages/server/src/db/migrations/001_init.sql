CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);           -- 'schema_version' = '1'
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL);  -- keys: ai, network, ui, auth
CREATE TABLE secrets (name TEXT PRIMARY KEY, iv BLOB NOT NULL, tag BLOB NOT NULL, ciphertext BLOB NOT NULL,
  last4 TEXT NOT NULL, updated_at TEXT NOT NULL);                       -- names: 'anthropic', 'deepseek', 'openai-compatible'
CREATE TABLE sessions (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE worlds (id TEXT PRIMARY KEY, name TEXT NOT NULL, seed INTEGER NOT NULL, config_json TEXT NOT NULL,
  created_at TEXT NOT NULL, tick INTEGER NOT NULL DEFAULT 0, speed INTEGER NOT NULL DEFAULT 0,
  snapshot_tick INTEGER, deleted INTEGER NOT NULL DEFAULT 0);
CREATE TABLE snapshots (world_id TEXT NOT NULL, tick INTEGER NOT NULL, schema INTEGER NOT NULL, data BLOB NOT NULL,
  created_at TEXT NOT NULL, PRIMARY KEY (world_id, tick));             -- keep newest 3 per world
CREATE TABLE events (world_id TEXT NOT NULL, seq INTEGER NOT NULL, tick INTEGER NOT NULL, type TEXT NOT NULL,
  payload_json TEXT NOT NULL, PRIMARY KEY (world_id, seq));
CREATE INDEX events_type ON events (world_id, type, tick);
CREATE TABLE memories (world_id TEXT NOT NULL, id INTEGER NOT NULL, human_id INTEGER NOT NULL, tick INTEGER NOT NULL,
  kind TEXT NOT NULL, text TEXT NOT NULL, importance INTEGER NOT NULL, people_json TEXT NOT NULL, tags_json TEXT NOT NULL,
  core INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (world_id, id));
CREATE INDEX memories_human ON memories (world_id, human_id, tick);
CREATE TABLE threads (world_id TEXT NOT NULL, id INTEGER NOT NULL, kind TEXT NOT NULL, participants_json TEXT NOT NULL,
  created_tick INTEGER NOT NULL, PRIMARY KEY (world_id, id));
CREATE TABLE messages (world_id TEXT NOT NULL, id INTEGER NOT NULL, thread_id INTEGER NOT NULL, tick INTEGER NOT NULL,
  author TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, native TEXT, fact_id INTEGER, status TEXT NOT NULL,
  delivered_tick INTEGER, PRIMARY KEY (world_id, id));                 -- author: 'creator' | 'human:<id>' | 'murmur'
CREATE TABLE inputs (world_id TEXT NOT NULL, seq INTEGER NOT NULL, tick INTEGER NOT NULL, kind TEXT NOT NULL,
  payload_json TEXT NOT NULL, PRIMARY KEY (world_id, seq));            -- every Creator action, for replay
CREATE TABLE prayers (world_id TEXT NOT NULL, id INTEGER NOT NULL, human_id INTEGER NOT NULL, tick INTEGER NOT NULL,
  text TEXT NOT NULL, status TEXT NOT NULL, context_json TEXT NOT NULL, PRIMARY KEY (world_id, id));
CREATE TABLE covenant_rules (world_id TEXT NOT NULL, id INTEGER NOT NULL, message_id INTEGER NOT NULL,
  rule_json TEXT NOT NULL, created_tick INTEGER NOT NULL, PRIMARY KEY (world_id, id));
CREATE TABLE ledger (world_id TEXT NOT NULL, seq INTEGER NOT NULL, tick INTEGER NOT NULL, kind TEXT NOT NULL,
  summary TEXT NOT NULL, details_json TEXT NOT NULL, PRIMARY KEY (world_id, seq));
CREATE TABLE chronicle (world_id TEXT NOT NULL, id INTEGER NOT NULL, tick_from INTEGER NOT NULL, tick_to INTEGER NOT NULL,
  scope TEXT NOT NULL, people_id INTEGER, text TEXT NOT NULL, source TEXT NOT NULL, PRIMARY KEY (world_id, id));
CREATE TABLE stats (world_id TEXT NOT NULL, day_index INTEGER NOT NULL, scope TEXT NOT NULL, faith REAL NOT NULL,
  awareness REAL NOT NULL, population INTEGER NOT NULL, extra_json TEXT NOT NULL, PRIMARY KEY (world_id, day_index, scope));
CREATE TABLE llm_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, world_id TEXT, request_id TEXT, kind TEXT NOT NULL,
  tier TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL, status TEXT NOT NULL, input_tokens INTEGER NOT NULL,
  cached_input_tokens INTEGER NOT NULL, cache_write_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL,
  reasoning_tokens INTEGER NOT NULL, cost_usd REAL NOT NULL, latency_ms INTEGER NOT NULL, created_at TEXT NOT NULL, error TEXT);
CREATE INDEX llm_calls_created ON llm_calls (created_at);
CREATE TABLE mind_log (world_id TEXT NOT NULL, request_id TEXT NOT NULL, kind TEXT NOT NULL, output_json TEXT NOT NULL,
  source TEXT NOT NULL, created_tick INTEGER NOT NULL, applied_tick INTEGER,
  PRIMARY KEY (world_id, request_id));                                 -- replay; prune > 60 game days
