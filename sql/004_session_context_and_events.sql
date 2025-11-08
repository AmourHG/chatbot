-- Migration: Session Context Embeddings ve Event Logging
-- Bu migration uzun vadeli context memory ve event tracking için tablolar ekler

-- 1. Session context embeddings tablosu
-- Her session için embedding-based long-term memory
CREATE TABLE IF NOT EXISTS session_context_embeddings (
  id SERIAL PRIMARY KEY,
  session_id VARCHAR(255) NOT NULL,
  user_id VARCHAR(255),
  context_text TEXT NOT NULL,
  embedding vector(768), -- Gemini text-embedding-004 için 768 boyut
  intent VARCHAR(50),
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now(),
  
  -- Index'ler
  UNIQUE (session_id)
);

-- pgvector similarity search için index
CREATE INDEX IF NOT EXISTS idx_session_context_embedding 
  ON session_context_embeddings USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

-- Session ID ile hızlı arama
CREATE INDEX IF NOT EXISTS idx_session_context_session_id 
  ON session_context_embeddings(session_id);

-- User ID ile arama
CREATE INDEX IF NOT EXISTS idx_session_context_user_id 
  ON session_context_embeddings(user_id);


-- 2. Events tablosu - tüm session event'lerini logla
CREATE TABLE IF NOT EXISTS events (
  id SERIAL PRIMARY KEY,
  session_id VARCHAR(255) NOT NULL,
  user_id VARCHAR(255),
  event_type VARCHAR(50) NOT NULL,
  metadata JSONB,
  created_at TIMESTAMP DEFAULT now()
);

-- Index'ler (CREATE TABLE dışında tanımlanır)
CREATE INDEX IF NOT EXISTS idx_events_session_id 
  ON events(session_id);

CREATE INDEX IF NOT EXISTS idx_events_user_id 
  ON events(user_id);

CREATE INDEX IF NOT EXISTS idx_events_type 
  ON events(event_type);

CREATE INDEX IF NOT EXISTS idx_events_created_at 
  ON events(created_at DESC);

-- JSONB metadata için GIN index (hızlı JSON sorguları)
CREATE INDEX IF NOT EXISTS idx_events_metadata 
  ON events USING gin(metadata);


-- 3. Helper function: Session context'i güncelle
CREATE OR REPLACE FUNCTION update_session_context(
  p_session_id VARCHAR(255),
  p_user_id VARCHAR(255),
  p_context_text TEXT,
  p_embedding vector(768),
  p_intent VARCHAR(50)
) RETURNS void AS $$
BEGIN
  INSERT INTO session_context_embeddings 
    (session_id, user_id, context_text, embedding, intent, created_at, updated_at)
  VALUES 
    (p_session_id, p_user_id, p_context_text, p_embedding, p_intent, now(), now())
  ON CONFLICT (session_id) 
  DO UPDATE SET
    context_text = EXCLUDED.context_text,
    embedding = EXCLUDED.embedding,
    intent = EXCLUDED.intent,
    updated_at = now();
END;
$$ LANGUAGE plpgsql;


-- 4. Helper function: Benzer session context'leri bul
CREATE OR REPLACE FUNCTION find_similar_sessions(
  p_embedding vector(768),
  p_limit INT DEFAULT 5
) RETURNS TABLE (
  session_id VARCHAR(255),
  user_id VARCHAR(255),
  context_text TEXT,
  intent VARCHAR(50),
  similarity FLOAT
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    sce.session_id,
    sce.user_id,
    sce.context_text,
    sce.intent,
    1 - (sce.embedding <-> p_embedding) as similarity
  FROM session_context_embeddings sce
  WHERE sce.embedding IS NOT NULL
  ORDER BY sce.embedding <-> p_embedding
  LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;


-- 5. Comment ekleyelim
COMMENT ON TABLE session_context_embeddings IS 
  'Session-level context embeddings for long-term memory and cross-session similarity search';

COMMENT ON TABLE events IS 
  'Event log for tracking user interactions, state transitions, and system events';

COMMENT ON FUNCTION update_session_context IS 
  'Upsert function for updating session context with new embedding';

COMMENT ON FUNCTION find_similar_sessions IS 
  'Find similar past sessions based on embedding similarity';

