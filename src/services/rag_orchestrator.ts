import { retrieveKB, retrievePosts } from './rag.js';
import { embed } from './embeddings.js';
import type { Intent } from './intent.js';

export type RAGSource = 'kb' | 'posts';

export interface RAGResult {
  source: RAGSource;
  content: string;
  relevanceScore?: number;
  metadata?: Record<string, any>;
}

export interface RAGConfig {
  kbLimit?: number;
  postsLimit?: number;
  minRelevanceScore?: number;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  
  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  return denominator === 0 ? 0 : dotProduct / denominator;
}

export function determineRAGSources(
  intent: Intent, 
  sessionState: string,
  message: string
): RAGSource[] {
  const sources: RAGSource[] = [];
  
  if (intent === 'tech_support') {
    sources.push('kb');
  }
  
  if (intent === 'refund_policy') {
    sources.push('kb');
    return sources;
  }
  
  if (intent === 'sales_query') {
    sources.push('posts');
  }
  
  if (intent === 'order_status') {
    sources.push('kb');
  }
  
  if (sources.length === 0) {
    sources.push('kb', 'posts');
  }
  
  return sources;
}

export async function orchestrateRetrieval(
  query: string,
  intent: Intent,
  sessionState: string = 'none',
  config: RAGConfig = {}
): Promise<{ 
  ragContext: string; 
  results: RAGResult[];
  embedding: number[];
}> {
  const {
    kbLimit = 3,
    postsLimit = 5
  } = config;
  
  const queryEmbedding = await embed(query);
  const sources = determineRAGSources(intent, sessionState, query);
  
  const retrievalPromises: Promise<RAGResult[]>[] = [];
  
  if (sources.includes('kb')) {
    retrievalPromises.push(
      retrieveKB(query, kbLimit).then(items => 
        items.map((content, idx) => ({
          source: 'kb' as RAGSource,
          content,
          relevanceScore: 1 - (idx * 0.1),
          metadata: { index: idx }
        }))
      ).catch(err => {
        console.error('KB retrieval error:', err);
        return [];
      })
    );
  }
  
  if (sources.includes('posts')) {
    retrievalPromises.push(
      retrievePosts(query, postsLimit).then(posts => 
        posts.map((p, idx) => ({
          source: 'posts' as RAGSource,
          content: `${p.title} - ${p.price} TL (${p.category})\n${p.description}\nLink: ${p.link}`,
          relevanceScore: 0.95 - (idx * 0.08),
          metadata: { 
            index: idx,
            postId: p.id,
            link: p.link,
            price: p.price
          }
        }))
      ).catch(err => {
        console.error('Posts retrieval error:', err);
        return [];
      })
    );
  }
  
  const allResults = (await Promise.all(retrievalPromises)).flat();
  allResults.sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0));
  
  let ragContext = '';
  
  if (allResults.length > 0) {
    const kbItems = allResults.filter(r => r.source === 'kb');
    const postItems = allResults.filter(r => r.source === 'posts');
    
    if (kbItems.length > 0) {
      ragContext += '\n\n📚 İlgili Bilgi Bankası:\n' + kbItems.map(r => r.content).join('\n---\n');
    }
    
    if (postItems.length > 0) {
      ragContext += '\n\n📋 Mevcut İlanlar:\n' + postItems.map(r => r.content).join('\n---\n');
    }
  }
  
  return {
    ragContext: ragContext.trim(),
    results: allResults,
    embedding: queryEmbedding
  };
}

