import Redis from 'ioredis';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { pool } from '../db/pool.js';

const redis = new Redis(process.env.REDIS_URL!);
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export async function getShortSummary(sessionId: string) {
  return redis.get(`session:${sessionId}:summary`);
}

export async function setShortSummary(sessionId: string, text: string) {
  return redis.setex(`session:${sessionId}:summary`, 60 * 60 * 24 * 7, text);
}

export async function saveMemoryToDB(
  userId: string, 
  key: string, 
  value: string, 
  confidence = 1
): Promise<void> {
  await pool.query(
    `INSERT INTO users (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`,
    [userId]
  );
  
  await pool.query(
    `INSERT INTO memories (user_id, key, value, confidence)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, key)
     DO UPDATE SET value = EXCLUDED.value, confidence = EXCLUDED.confidence, updated_at = now()`,
    [userId, key, value, confidence]
  );
}

export async function updateSessionSummary(
  userId: string,
  prev: string | null, 
  userMsg: string, 
  botMsg: string
): Promise<string> {
  const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash-001' });
  const prompt = `Aşağıdaki diyalog kısa ve faydalı bir özet halinde güncellenmeli.\n`+
  `Özet; kullanıcının niyetini, tercihlerini ve açık kalan noktaları içersin.\n`+
  `Önceki özet: """${prev ?? ''}"""\nYeni mesaj: USER: """${userMsg}"""\nYanıtın: ASSISTANT: """${botMsg}"""\nGüncellenmiş özet:`;
  
  const { response } = await model.generateContent(prompt);
  const updatedSummary = response.text().trim();
  
  await saveMemoryToDB(userId, 'session_summary', updatedSummary, 1.0);
  
  return updatedSummary;
}

