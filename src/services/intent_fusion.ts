import { embed } from './embeddings.js';
import { pool } from '../db/pool.js';
import type { Intent } from './intent.js';

const INTENT_WEIGHTS: Record<Intent, number> = {
  'tech_support': 0.85,
  'refund_policy': 0.90,
  'sales_query': 0.75,
  'order_status': 0.70,
  'handoff_human': 0.60
};

interface CategoryEmbedding {
  category: string;
  keywords: string[];
  representativeEmbedding?: number[];
}

const KNOWN_CATEGORIES: CategoryEmbedding[] = [
  { category: 'login_errors', keywords: ['giriş', 'login', 'şifre', 'parola', 'hesap', 'oturum'] },
  { category: 'payment_issues', keywords: ['ödeme', 'payment', 'kart', 'banka', 'iban'] },
  { category: 'refund_policy', keywords: ['iade', 'refund', 'para', 'geri', 'iptal'] },
  { category: 'technical_errors', keywords: ['hata', 'error', 'bug', 'sorun', 'çalışmıyor'] },
  { category: 'post_search', keywords: ['ilan', 'post', 'oyun', 'game', 'hesap', 'account', 'satın', 'al'] },
];

/**
 * Mesaj embedding'i ile KB kategorilerini karşılaştırarak intent'i güçlendirir
 */
export async function fuseIntentWithEmbedding(
  messageEmbedding: number[],
  rawIntent: Intent,
  message: string
): Promise<{
  finalIntent: Intent;
  confidence: number;
  suggestedCategory?: string;
}> {
  try {
    const detectedCategory = detectCategoryByKeywords(message);
    let embeddingSimilarity = 0;
    let suggestedCategory: string | undefined;
    
    if (detectedCategory) {
      suggestedCategory = detectedCategory;
      const categoryEmbedding = await getCategoryEmbedding(detectedCategory);
      
      if (categoryEmbedding) {
        embeddingSimilarity = cosineSimilarity(messageEmbedding, categoryEmbedding);
      }
    }
    
    const intentWeight = INTENT_WEIGHTS[rawIntent] || 0.5;
    let finalIntent = rawIntent;
    let confidence = intentWeight;
    
    if (embeddingSimilarity > 0.7 && suggestedCategory?.includes('error')) {
      finalIntent = 'tech_support';
      confidence = Math.min(0.95, intentWeight + embeddingSimilarity * 0.2);
    }
    
    if (suggestedCategory === 'refund_policy' && embeddingSimilarity > 0.65) {
      finalIntent = 'refund_policy';
      confidence = Math.min(0.95, intentWeight + 0.15);
    }
    
    if (suggestedCategory === 'post_search' && rawIntent === 'sales_query') {
      confidence = Math.min(0.90, intentWeight + 0.1);
    }
    
    return {
      finalIntent,
      confidence,
      suggestedCategory
    };
    
  } catch (err) {
    console.error('Intent fusion error:', err);
    return {
      finalIntent: rawIntent,
      confidence: 0.5
    };
  }
}

function detectCategoryByKeywords(message: string): string | null {
  const lowerMessage = message.toLowerCase();
  
  for (const cat of KNOWN_CATEGORIES) {
    const matchCount = cat.keywords.filter(kw => lowerMessage.includes(kw)).length;
    if (matchCount >= 1) {
      return cat.category;
    }
  }
  
  return null;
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

async function getCategoryEmbedding(category: string): Promise<number[] | null> {
  try {
    const { rows } = await pool.query(
      `SELECT embedding FROM kb WHERE title ILIKE $1 LIMIT 1`,
      [`%${category}%`]
    );
    
    if (rows.length > 0 && rows[0].embedding) {
      const embeddingStr = rows[0].embedding as string;
      
      if (typeof embeddingStr === 'string') {
        const cleaned = embeddingStr.replace(/[\[\]]/g, '');
        return cleaned.split(',').map(v => parseFloat(v.trim()));
      }
      
      if (Array.isArray(rows[0].embedding)) {
        return rows[0].embedding;
      }
    }
  } catch (err) {
    console.error('getCategoryEmbedding error:', err);
  }
  
  return null;
}

export async function embedAndFuseIntent(
  message: string,
  rawIntent: Intent
): Promise<{
  finalIntent: Intent;
  confidence: number;
  embedding: number[];
  suggestedCategory?: string;
}> {
  const embedding = await embed(message);
  const fusion = await fuseIntentWithEmbedding(embedding, rawIntent, message);
  
  return {
    ...fusion,
    embedding
  };
}

