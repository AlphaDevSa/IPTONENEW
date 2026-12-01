CREATE TABLE IF NOT EXISTS seo_page_metadata (
  destination_path text PRIMARY KEY,
  title text NOT NULL,
  description text NOT NULL,
  keywords text NOT NULL,
  updated_by text REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  CHECK (
    destination_path LIKE '/%'
    AND destination_path NOT LIKE '//%'
    AND position('?' in destination_path) = 0
    AND position('#' in destination_path) = 0
  ),
  CHECK (length(trim(title)) BETWEEN 1 AND 160),
  CHECK (length(trim(description)) BETWEEN 1 AND 500),
  CHECK (length(trim(keywords)) BETWEEN 1 AND 3000)
);

CREATE INDEX IF NOT EXISTS seo_page_metadata_updated_at_idx
  ON seo_page_metadata (updated_at DESC);
