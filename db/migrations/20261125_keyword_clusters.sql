CREATE TABLE IF NOT EXISTS keyword_clusters (
  id bigserial PRIMARY KEY,
  term text NOT NULL,
  topic text NOT NULL,
  intent text NOT NULL CHECK (intent IN ('informational', 'commercial', 'transactional', 'navigational')),
  destination_path text NOT NULL,
  notes text NOT NULL DEFAULT '',
  created_by text REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by text REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  CHECK (length(trim(term)) BETWEEN 1 AND 200),
  CHECK (length(trim(topic)) BETWEEN 1 AND 120),
  CHECK (length(notes) <= 2000),
  CHECK (
    destination_path LIKE '/%'
    AND destination_path NOT LIKE '//%'
    AND position('?' in destination_path) = 0
    AND position('#' in destination_path) = 0
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS keyword_clusters_term_topic_unique_idx
  ON keyword_clusters (lower(term), lower(topic));
CREATE INDEX IF NOT EXISTS keyword_clusters_topic_idx ON keyword_clusters (topic);
CREATE INDEX IF NOT EXISTS keyword_clusters_intent_idx ON keyword_clusters (intent);
CREATE INDEX IF NOT EXISTS keyword_clusters_destination_path_idx ON keyword_clusters (destination_path);
