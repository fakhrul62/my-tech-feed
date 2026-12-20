-- Companies being tracked (seeded from data/companies.json).
CREATE TABLE companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  website TEXT,
  github TEXT NOT NULL DEFAULT '[]',   -- JSON array of GitHub handles
  tier INTEGER NOT NULL DEFAULT 2      -- 1 = checked most often
);

-- One row per thing we poll: a GitHub org, a feed, a news page, a Hugging Face org, a YouTube channel.
CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  company_id TEXT,
  kind TEXT NOT NULL,                  -- github | rss | youtube | hf | page | hn
  target TEXT NOT NULL,
  label TEXT,
  interval_min INTEGER NOT NULL DEFAULT 60,
  next_check INTEGER NOT NULL DEFAULT 0,
  last_checked INTEGER,
  last_ok INTEGER,
  last_error TEXT,
  fail_count INTEGER NOT NULL DEFAULT 0,
  etag TEXT,
  last_modified TEXT,
  state TEXT,                          -- per-source JSON (for example the links a news page already had)
  item_count INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX sources_due ON sources (enabled, next_check);
CREATE INDEX sources_company ON sources (company_id);

-- Everything the collector found.
CREATE TABLE items (
  id TEXT PRIMARY KEY,
  company_id TEXT,
  source_id TEXT,
  kind TEXT NOT NULL,                  -- model | release | blog | paper | repo | video | commits | buzz
  title TEXT NOT NULL,
  summary TEXT,
  content TEXT,
  content_type TEXT,                   -- html | markdown | null
  url TEXT,
  image TEXT,
  published_at INTEGER NOT NULL,       -- when the company published it (ms)
  created_at INTEGER NOT NULL,         -- when my-feed first saw it (ms)
  importance INTEGER NOT NULL DEFAULT 2, -- 1 low, 2 normal, 3 big news
  meta TEXT                            -- JSON (commit counts, points, tags...)
);
CREATE INDEX items_published ON items (published_at DESC);
CREATE INDEX items_created ON items (created_at);
CREATE INDEX items_company ON items (company_id, published_at DESC);

-- One row per collector run, for the "checked 20s ago" status.
CREATE TABLE runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  checked INTEGER NOT NULL DEFAULT 0,
  new_items INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0
);
