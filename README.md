# 🤖 Itemsatis Chatbot

Itemsatis.com için geliştirilmiş, AI destekli müşteri hizmetleri chatbot'u. Google Gemini AI, RAG (Retrieval Augmented Generation) ve WebSocket teknolojileri kullanılarak geliştirilmiştir.

## ✨ Özellikler

- **AI Destekli Sohbet**: Google Gemini AI ile doğal dil işleme
- **RAG (Retrieval Augmented Generation)**: Bilgi bankası ve ilan verilerinden akıllı bilgi çekme
- **Intent Classification**: Kullanıcı niyetlerini otomatik algılama
- **WebSocket Desteği**: Gerçek zamanlı iletişim
- **Message Buffering**: Hızlı ardışık mesajları birleştirme
- **Rate Limiting**: Flood koruması
- **Session Management**: Kullanıcı oturum yönetimi ve hafıza
- **Vector Search**: pgvector ile semantik arama
- **Caching**: Redis ile performans optimizasyonu

## 🛠️ Teknolojiler

- **Backend**: Node.js, TypeScript, Express.js
- **Real-time**: Socket.IO
- **AI**: Google Gemini AI (Gemini 2.0 Flash)
- **Database**: PostgreSQL + pgvector
- **Cache**: Redis
- **Embeddings**: text-embedding-004

## 📋 Gereksinimler

- Node.js 18+
- Docker & Docker Compose
- Google Gemini API Key

## 🚀 Kurulum

### 1. Projeyi Klonlayın

```bash
git clone <repository-url>
cd itemchatbotgemini
```

### 2. Bağımlılıkları Yükleyin

```bash
npm install
```

### 3. Ortam Değişkenlerini Ayarlayın

`.env` dosyası oluşturun:

```env
# Gemini AI
GEMINI_API_KEY=your_api_key_here
GEMINI_GENERATION_MODEL=gemini-2.0-flash-exp
GEMINI_EMBEDDING_MODEL=text-embedding-004

# PostgreSQL
PGHOST=localhost
PGPORT=5432
PGDATABASE=itemsatis
PGUSER=postgres
PGPASSWORD=postgres

# Redis
REDIS_URL=redis://localhost:6379

# Server
PORT=3000

# Opsiyonel
ENABLE_RAG_CACHE=true
ENABLE_EVENT_DB_LOGGING=false
```

### 4. Docker Container'ları Başlatın

```bash
docker-compose up -d
```

### 5. Veritabanı Migrasyonlarını Çalıştırın

```bash
npm run db:migrate
```

### 6. İlanları İçe Aktarın

```bash
npm run import:posts
```

### 7. Embedding'leri Oluşturun

⚠️ **Not**: Bu işlem 30-45 dakika sürebilir.

```bash
npm run import:embeddings
```

### 8. Sunucuyu Başlatın

**Geliştirme modu:**
```bash
npm run dev
```

**Production modu:**
```bash
npm run build
npm start
```

## 📁 Proje Yapısı

```
itemchatbotgemini/
├── src/
│   ├── index.ts              # Ana giriş noktası
│   ├── app.ts                # Express uygulaması
│   ├── db/
│   │   └── pool.ts           # PostgreSQL bağlantı havuzu
│   ├── server/
│   │   └── socket.ts         # WebSocket server
│   ├── routes/
│   │   └── chat.ts           # REST API route'ları
│   ├── middleware/
│   │   └── message_buffer.ts # Mesaj buffering ve rate limiting
│   ├── services/
│   │   ├── chat_pipeline.ts  # Ana chat işleme pipeline'ı
│   │   ├── intent.ts         # Intent classification
│   │   ├── intent_fusion.ts  # Intent + embedding fusion
│   │   ├── rag.ts            # RAG retrieval
│   │   ├── rag_orchestrator.ts # RAG orchestration
│   │   ├── rag_cache.ts      # RAG cache yönetimi
│   │   ├── embeddings.ts     # Embedding oluşturma
│   │   ├── memory.ts         # Session memory yönetimi
│   │   ├── state_manager.ts  # Session state yönetimi
│   │   ├── tools.ts          # AI tools (arama, stok kontrolü)
│   │   └── event_logger.ts   # Event logging
│   └── scripts/
│       ├── importPosts.ts    # İlan import scripti
│       └── generateEmbeddings.ts # Embedding oluşturma scripti
├── sql/
│   ├── 001_init.sql          # Temel tablolar
│   ├── 002_pgvector.sql      # pgvector extension
│   ├── 003_seed.sql          # Seed data
│   └── 004_session_context_and_events.sql # Session ve event tabloları
├── public/
│   └── chat.html             # WebSocket test arayüzü
├── docker-compose.yml        # Docker yapılandırması
└── package.json
```

## 🔌 API Kullanımı

### REST API

**POST** `/chat`

```json
{
  "userId": "user123",
  "sessionId": "session456",
  "message": "GTA 5 oyunu var mı?"
}
```

**Yanıt:**
```json
{
  "reply": "Evet, GTA 5 oyunu mevcut...",
  "intent": "sales_query",
  "confidence": 0.95,
  "sessionState": "none",
  "ragSourcesUsed": ["posts"]
}
```

### WebSocket API

**Bağlantı:**
```javascript
const socket = io('http://localhost:3000');

socket.on('connect', () => {
  socket.emit('identify', {
    userId: 'user123',
    sessionId: 'session456'
  });
});
```

**Mesaj Gönderme:**
```javascript
socket.emit('user_message', {
  userId: 'user123',
  sessionId: 'session456',
  message: 'Merhaba'
});
```

**Yanıt Dinleme:**
```javascript
socket.on('bot_reply', (response) => {
  console.log(response.reply);
});

socket.on('bot_typing', ({ typing }) => {
  console.log('Bot typing:', typing);
});
```

## 🎯 Intent Türleri

- `sales_query`: Satış sorguları (ilan arama)
- `order_status`: Sipariş durumu sorguları
- `tech_support`: Teknik destek
- `refund_policy`: İade politikası
- `handoff_human`: İnsan desteğine yönlendirme

## 🔧 Yapılandırma

### Rate Limiting

Varsayılan: Dakikada maksimum 20 mesaj

`src/middleware/message_buffer.ts` dosyasında `MAX_MESSAGES_PER_MINUTE` değişkenini düzenleyebilirsiniz.

### Message Buffering

Hızlı ardışık mesajlar otomatik olarak birleştirilir:
- Kısa mesajlar (1-4 kelime): 3 saniye bekleme
- Orta mesajlar (5-9 kelime): 2 saniye bekleme
- Uzun mesajlar (10+ kelime): 1 saniye bekleme

### RAG Cache

RAG sonuçları Redis'te cache'lenir (varsayılan TTL: 1 saat). Cache'i devre dışı bırakmak için:

```env
ENABLE_RAG_CACHE=false
```

## 📊 Veritabanı Şeması

### Ana Tablolar

- `posts`: İlanlar (embedding ile)
- `kb`: Bilgi bankası (embedding ile)
- `users`: Kullanıcılar
- `memories`: Kullanıcı hafızası
- `session_context_embeddings`: Session context embeddings
- `events`: Event logları (opsiyonel)

## 🧪 Test

WebSocket test arayüzü için:

```
http://localhost:3000/chat.html
```

## 📝 Scripts

```bash
# Geliştirme modu (hot reload)
npm run dev

# Production build
npm run build

# Production start
npm start

# Veritabanı migrasyonları
npm run db:migrate

# Seed data
npm run db:seed

# İlan import
npm run import:posts

# Embedding oluşturma
npm run import:embeddings
```


### Embedding Oluşturma Hatası

- Gemini API key'inin geçerli olduğundan emin olun
- API rate limit'lerini kontrol edin
- Script otomatik retry mekanizması kullanır

## 📚 Ek Dokümantasyon

- [Sistem Mimarisi](docs/SYSTEM_ARCHITECTURE.md) - Detaylı mimari dokümantasyonu ve diyagramlar


## 🖼️ Görseller

Aşağıda test arayüzüne ait bir örnek ekran görüntüsü görebilirsiniz:

![Test Arayüzü](docs/test1.png)


## 👨‍💻 Geliştirici

**Hüseyin Gencan**


