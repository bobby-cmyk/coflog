ALTER TABLE magic_links ADD COLUMN code_hash TEXT;
ALTER TABLE magic_links ADD COLUMN failed_attempts INTEGER NOT NULL DEFAULT 0;
