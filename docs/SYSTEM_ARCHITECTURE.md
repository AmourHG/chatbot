# 🏗️ Sistem Mimarisi

Bu dokümantasyon, Itemsatis Chatbot'un sistem mimarisini Mermaid diyagramları ile açıklamaktadır.

## 📊 Genel Sistem Mimarisi

```mermaid
graph TB
    subgraph "Client Layer"
        Web[Web Browser]
        Mobile[Mobile App]
        API_Client[API Client]
    end

    subgraph "Application Layer"
        Express[Express.js Server]
        SocketIO[Socket.IO Server]
        REST[REST API Routes]
    end

    subgraph "Business Logic Layer"
        Pipeline[Chat Pipeline]
        Intent[Intent Classification]
        RAG[RAG Orchestrator]
        Memory[Memory Manager]
        State[State Manager]
        Buffer[Message Buffer]
    end

    subgraph "AI Services"
        Gemini[Google Gemini AI]
        Embedding[Embedding Service]
    end

    subgraph "Data Layer"
        PostgreSQL[(PostgreSQL<br/>+ pgvector)]
        Redis[(Redis Cache)]
    end

    subgraph "External Services"
        ItemsatisAPI[Itemsatis API]
    end

    Web --> SocketIO
    Mobile --> SocketIO
    API_Client --> REST
    REST --> Express
    SocketIO --> Express
    Express --> Pipeline
    Pipeline --> Intent
    Pipeline --> RAG
    Pipeline --> Memory
    Pipeline --> State
    Pipeline --> Buffer
    Intent --> Gemini
    RAG --> Embedding
    RAG --> PostgreSQL
    RAG --> Redis
    Memory --> Redis
    Memory --> PostgreSQL
    State --> Redis
    Buffer --> Redis
    Pipeline --> ItemsatisAPI
    Embedding --> Gemini
```

## 🔄 Chat Pipeline Akış Diyagramı

```mermaid
flowchart TD
    Start([Kullanıcı Mesajı]) --> RateLimit{Rate Limit<br/>Kontrolü}
    RateLimit -->|Limit Aşıldı| Drop[Drop Message]
    RateLimit -->|OK| Buffer[Message Buffer]
    Buffer --> Flush{Buffer<br/>Hazır mı?}
    Flush -->|Hayır| Wait[Bekle]
    Flush -->|Evet| Session[Session State Getir]
    Session --> Intent[Intent Classification]
    Intent --> Fusion[Intent + Embedding Fusion]
    Fusion --> RAGSource[RAG Kaynak Belirleme]
    RAGSource --> Cache{RAG Cache<br/>Kontrolü}
    Cache -->|Hit| CachedResult[Cache'den Getir]
    Cache -->|Miss| RAGRetrieval[RAG Retrieval]
    RAGRetrieval --> KB[KB Search]
    RAGRetrieval --> Posts[Posts Search]
    KB --> Combine[Sonuçları Birleştir]
    Posts --> Combine
    Combine --> SaveCache[Cache'e Kaydet]
    CachedResult --> Memory[Memory Getir]
    SaveCache --> Memory
    Memory --> Context[Context Oluştur]
    Context --> LLM[Gemini LLM]
    LLM --> ToolCheck{Tool Call<br/>Var mı?}
    ToolCheck -->|Evet| ExecuteTool[Tool Execute]
    ExecuteTool --> LLM
    ToolCheck -->|Hayır| Response[Yanıt Oluştur]
    Response --> UpdateState[State Güncelle]
    UpdateState --> UpdateMemory[Memory Güncelle]
    UpdateMemory --> Log[Event Log]
    Log --> End([Kullanıcıya Gönder])
    Wait --> Flush
    Drop --> End
```

## 🧩 Bileşen Diyagramı

```mermaid
graph LR
    subgraph "Core Services"
        CP[Chat Pipeline<br/>Ana İşlem Motoru]
        INT[Intent Service<br/>Niyet Algılama]
        IF[Intent Fusion<br/>Embedding Fusion]
        RO[RAG Orchestrator<br/>Bilgi Çekme]
        RC[RAG Cache<br/>Cache Yönetimi]
    end

    subgraph "Support Services"
        MEM[Memory Service<br/>Hafıza Yönetimi]
        SM[State Manager<br/>Session Yönetimi]
        MB[Message Buffer<br/>Mesaj Birleştirme]
        EL[Event Logger<br/>Event Kayıt]
        EMB[Embedding Service<br/>Embedding Oluşturma]
    end

    subgraph "Tools"
        TOOLS[Tools Service<br/>Arama, Stok Kontrolü]
    end

    subgraph "Infrastructure"
        DB[(PostgreSQL)]
        REDIS[(Redis)]
        GEMINI[Gemini AI]
    end

    CP --> INT
    CP --> IF
    CP --> RO
    CP --> MEM
    CP --> SM
    CP --> MB
    CP --> TOOLS
    INT --> GEMINI
    IF --> EMB
    IF --> DB
    RO --> RC
    RO --> EMB
    RO --> DB
    RC --> REDIS
    MEM --> REDIS
    MEM --> DB
    SM --> REDIS
    MB --> REDIS
    EL --> REDIS
    EL --> DB
    EMB --> GEMINI
    TOOLS --> DB
```

## 🗄️ Veritabanı Şeması

```mermaid
erDiagram
    POSTS ||--o{ SESSION_CONTEXT_EMBEDDINGS : "references"
    KB ||--o{ SESSION_CONTEXT_EMBEDDINGS : "references"
    USERS ||--o{ MEMORIES : "has"
    USERS ||--o{ EVENTS : "generates"
    SESSIONS ||--o{ EVENTS : "generates"
    
    POSTS {
        int id PK
        string title
        text description
        decimal price
        string category_name
        string type_name
        vector embedding
        string url
        string post_seo
    }
    
    KB {
        int id PK
        string title
        text body
        vector embedding
    }
    
    USERS {
        string id PK
        timestamp created_at
    }
    
    MEMORIES {
        int id PK
        string user_id FK
        string key
        text value
        decimal confidence
        timestamp created_at
        timestamp updated_at
    }
    
    SESSION_CONTEXT_EMBEDDINGS {
        int id PK
        string session_id
        string user_id
        text context_text
        vector embedding
        string intent
        timestamp created_at
        timestamp updated_at
    }
    
    EVENTS {
        int id PK
        string session_id
        string user_id
        string event_type
        jsonb metadata
        timestamp created_at
    }
```

## 🧠 RAG (Retrieval Augmented Generation) Mimarisi

```mermaid
graph TB
    Query[Kullanıcı Sorgusu] --> Embed[Embedding Oluştur]
    Embed --> IntentCheck{Intent<br/>Türü?}
    
    IntentCheck -->|tech_support| KBOnly[KB Search Only]
    IntentCheck -->|refund_policy| KBOnly
    IntentCheck -->|sales_query| PostsOnly[Posts Search Only]
    IntentCheck -->|order_status| KBOnly
    IntentCheck -->|other| Both[KB + Posts]
    
    KBOnly --> KBVector[KB Vector Search]
    PostsOnly --> PostsVector[Posts Vector Search]
    Both --> KBVector
    Both --> PostsVector
    
    KBVector --> PostgreSQL[(PostgreSQL<br/>pgvector)]
    PostsVector --> PostgreSQL
    
    PostgreSQL --> Results[Sonuçlar]
    Results --> Rank[Relevance Ranking]
    Rank --> Combine[Context Birleştirme]
    Combine --> CacheCheck{Cache<br/>Var mı?}
    
    CacheCheck -->|Evet| CacheHit[Cache'den Getir]
    CacheCheck -->|Hayır| CacheMiss[Yeni Retrieval]
    CacheMiss --> SaveCache[Cache'e Kaydet]
    SaveCache --> Context[Final Context]
    CacheHit --> Context
    Context --> LLM[LLM'e Gönder]
```

## 📡 Sequence Diyagramı - Mesaj İşleme

```mermaid
sequenceDiagram
    participant Client
    participant SocketIO
    participant Buffer
    participant Pipeline
    participant Intent
    participant RAG
    participant LLM
    participant Redis
    participant PostgreSQL

    Client->>SocketIO: user_message
    SocketIO->>Buffer: bufferMessage()
    Buffer->>Redis: Store message
    Buffer->>Buffer: maybeFlushMessage()
    Buffer-->>SocketIO: combinedMessage
    
    SocketIO->>Pipeline: processChatMessage()
    Pipeline->>Buffer: checkRateLimit()
    Buffer->>Redis: Check rate
    Redis-->>Buffer: rate status
    Buffer-->>Pipeline: isRateLimited
    
    Pipeline->>Pipeline: getSessionState()
    Pipeline->>Redis: Get session
    Redis-->>Pipeline: session data
    
    Pipeline->>Intent: classifyIntent()
    Intent->>LLM: Classify
    LLM-->>Intent: intent
    Intent-->>Pipeline: rawIntent
    
    Pipeline->>RAG: embedAndFuseIntent()
    RAG->>LLM: Generate embedding
    LLM-->>RAG: embedding
    RAG->>RAG: fuseIntentWithEmbedding()
    RAG-->>Pipeline: finalIntent, confidence
    
    Pipeline->>RAG: orchestrateRetrieval()
    RAG->>Redis: Check cache
    alt Cache Hit
        Redis-->>RAG: cached results
    else Cache Miss
        RAG->>PostgreSQL: Vector search (KB)
        RAG->>PostgreSQL: Vector search (Posts)
        PostgreSQL-->>RAG: results
        RAG->>Redis: Cache results
    end
    RAG-->>Pipeline: ragContext
    
    Pipeline->>Redis: getShortSummary()
    Redis-->>Pipeline: memory
    
    Pipeline->>LLM: generateContent()
    LLM-->>Pipeline: response
    
    alt Tool Call
        Pipeline->>PostgreSQL: Execute tool
        PostgreSQL-->>Pipeline: tool result
        Pipeline->>LLM: generateContent() with tool result
        LLM-->>Pipeline: final response
    end
    
    Pipeline->>Redis: setSessionState()
    Pipeline->>Redis: setShortSummary()
    Pipeline->>Redis: logEvent()
    Pipeline-->>SocketIO: response
    
    SocketIO->>Client: bot_reply
```

---



## 📚 İlgili Dokümantasyon

- [README.md](../README.md) - Proje genel bakış ve kurulum


---

**Son Güncelleme**: 2025
