CREATE EXTENSION IF NOT EXISTS vector;

-- embedding kolonları
ALTER TABLE kb      ADD COLUMN IF NOT EXISTS embedding vector(768);
ALTER TABLE products ADD COLUMN IF NOT EXISTS embedding vector(768);
ALTER TABLE posts   ADD COLUMN IF NOT EXISTS embedding vector(768);

-- memories için key unique (kullanıcı başına)
CREATE UNIQUE INDEX IF NOT EXISTS memories_user_key_idx ON memories(user_id, key);

