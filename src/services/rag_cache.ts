import Redis from 'ioredis';
import crypto from 'crypto';
import type { RAGResult } from './rag_orchestrator.js';

const redis = new Redis(process.env.REDIS_URL!);

const DEFAULT_CACHE_TTL = 60 * 60;

export function generateCacheKey(
  query: string, 
  intent: string, 
  sessionState: string,
  sources: string[]
): string {
  const data = JSON.stringify({
    query: query.toLowerCase().trim(),
    intent,
    sessionState,
    sources: sources.sort()
  });
  
  const hash = crypto.createHash('sha256').update(data).digest('hex');
  return `rag:cache:${hash}`;
}

export async function setCachedRAGResults(
  cacheKey: string,
  ragContext: string,
  results: RAGResult[],
  embedding: number[],
  ttl: number = DEFAULT_CACHE_TTL
): Promise<void> {
  try {
    const cacheData = {
      ragContext,
      results,
      embedding,
      cachedAt: Date.now()
    };
    
    await redis.setex(cacheKey, ttl, JSON.stringify(cacheData));
  } catch (err) {
    console.error('Failed to cache RAG results:', err);
  }
}

export async function getCachedRAGResults(
  cacheKey: string
): Promise<{
  ragContext: string;
  results: RAGResult[];
  embedding: number[];
  cachedAt: number;
} | null> {
  try {
    const data = await redis.get(cacheKey);
    
    if (!data) {
      return null;
    }
    
    return JSON.parse(data);
  } catch (err) {
    console.error('Failed to get cached RAG results:', err);
    return null;
  }
}

