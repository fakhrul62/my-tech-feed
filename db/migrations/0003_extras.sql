-- Extra content shown on an update's page (reader-view article, README, commit list, comments), cached.
CREATE TABLE extras (
  item_id TEXT NOT NULL,
  part TEXT NOT NULL,          -- article | readme | commits | comments
  body TEXT NOT NULL,          -- JSON or markdown
  fetched_at INTEGER NOT NULL,
  PRIMARY KEY (item_id, part)
);
