CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  phone TEXT,
  email TEXT,
  created_at TIMESTAMP DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  started_at TIMESTAMP DEFAULT now(),
  last_interaction TIMESTAMP DEFAULT now()
);

CREATE TABLE IF NOT EXISTS memories (
  id SERIAL PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  key TEXT,
  value TEXT,
  confidence REAL,
  updated_at TIMESTAMP DEFAULT now(),
  UNIQUE(user_id, key)
);

CREATE TABLE IF NOT EXISTS kb (
  id SERIAL PRIMARY KEY,
  title TEXT,
  body TEXT
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT,
  description TEXT,
  price NUMERIC,
  currency TEXT,
  stock INT,
  tags TEXT[]
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  category_id TEXT,
  user_id TEXT,
  pinned TEXT,
  featured TEXT,
  title TEXT,
  price NUMERIC,
  description TEXT,
  url TEXT,
  category_name TEXT,
  type_name TEXT,
  post_type TEXT,
  category_image TEXT,
  category_seo TEXT,
  post_seo TEXT,
  created_at TIMESTAMP DEFAULT now()
);


CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  session_id TEXT,
  role TEXT,
  content TEXT,
  created_at TIMESTAMP DEFAULT now()
);

