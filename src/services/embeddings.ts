import { GoogleGenerativeAI } from '@google/generative-ai';

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
const EMB_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004';

export async function embed(text: string): Promise<number[]> {
  const model = genAI.getGenerativeModel({ model: EMB_MODEL });
  const res = await model.embedContent({ content: { parts: [{ text }] } });
  // @ts-ignore: sdk returns embedding.values
  return res.embedding.values as number[];
}

