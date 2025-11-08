-- Migration: Remove Products, Update Posts structure
-- Posts artık sistemdeki tek satış item kaynağı

-- 1. Products tablosunu ve ilgili index'leri drop et
DROP TABLE IF EXISTS products CASCADE;

-- 2. Posts tablosunu güncelle (zaten var ama yapıyı standardize edelim)
-- Önce mevcut yapıyı kontrol et, sonra eksik kolonları ekle

-- Eğer posts yoksa oluştur (muhtemelen var)
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  title TEXT NOT NULL,
  body TEXT,
  price NUMERIC,
  currency TEXT DEFAULT 'TL',
  quantity INT DEFAULT 1,
  tags TEXT[],
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now(),
  embedding vector(768)
);

-- Eksik kolonları ekle (ALTER TABLE IF NOT EXISTS yok, try-catch kullanıyoruz)
DO $$ 
BEGIN
  -- quantity kolonu yoksa ekle
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='posts' AND column_name='quantity') THEN
    ALTER TABLE posts ADD COLUMN quantity INT DEFAULT 1;
  END IF;
  
  -- currency kolonu yoksa ekle
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='posts' AND column_name='currency') THEN
    ALTER TABLE posts ADD COLUMN currency TEXT DEFAULT 'TL';
  END IF;
  
  -- tags kolonu yoksa ekle
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='posts' AND column_name='tags') THEN
    ALTER TABLE posts ADD COLUMN tags TEXT[];
  END IF;
  
  -- user_id kolonu yoksa ekle
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='posts' AND column_name='user_id') THEN
    ALTER TABLE posts ADD COLUMN user_id TEXT;
  END IF;
  
  -- body kolonu yoksa ekle
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_name='posts' AND column_name='body') THEN
    ALTER TABLE posts ADD COLUMN body TEXT;
  END IF;
END $$;

-- 3. Index'leri oluştur
CREATE INDEX IF NOT EXISTS posts_updated_at_idx 
  ON posts(updated_at DESC);

CREATE INDEX IF NOT EXISTS posts_price_idx 
  ON posts(price);

CREATE INDEX IF NOT EXISTS posts_user_id_idx 
  ON posts(user_id);

-- pgvector similarity search için (zaten varsa skip)
CREATE INDEX IF NOT EXISTS posts_embedding_idx 
  ON posts USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

-- 4. Helper function: Update post with embedding
CREATE OR REPLACE FUNCTION update_post_embedding(
  p_id TEXT,
  p_embedding vector(768)
) RETURNS void AS $$
BEGIN
  UPDATE posts 
  SET embedding = p_embedding, 
      updated_at = now()
  WHERE id = p_id;
END;
$$ LANGUAGE plpgsql;

-- 5. Helper function: Search posts by price range
CREATE OR REPLACE FUNCTION search_posts_by_price(
  min_price NUMERIC DEFAULT 0,
  max_price NUMERIC DEFAULT 999999,
  p_limit INT DEFAULT 10
) RETURNS TABLE (
  id TEXT,
  title TEXT,
  price NUMERIC,
  currency TEXT,
  quantity INT
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    p.id,
    p.title,
    p.price,
    p.currency,
    p.quantity
  FROM posts p
  WHERE p.price >= min_price 
    AND p.price <= max_price
    AND p.quantity > 0
  ORDER BY p.updated_at DESC
  LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;

-- 6. Comment ekleyelim
COMMENT ON TABLE posts IS 
  'Active sale listings (ilanlar) in the store. Replaces the old products table completely.';

COMMENT ON COLUMN posts.embedding IS 
  'Text embedding vector (768d) for semantic search via pgvector';

COMMENT ON COLUMN posts.quantity IS 
  'Available quantity. 0 = sold out';

COMMENT ON COLUMN posts.tags IS 
  'Array of category/type tags for filtering';

-- Migration başarılı
SELECT 'Migration 005 completed: Products removed, Posts updated' AS status;

