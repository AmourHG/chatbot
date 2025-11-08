import { GoogleGenerativeAI } from '@google/generative-ai';

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
const INTENTS = [
  'sales_query',
  'order_status',
  'tech_support',
  'refund_policy',
  'handoff_human'
] as const;
export type Intent = typeof INTENTS[number];

export async function classifyIntent(utterance: string): Promise<Intent> {
  const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash-lite-001' });
  const prompt = `Kullanıcı niyetini sadece şu etiketlerden biriyle döndür: ${INTENTS.join(', ')}.\n` +
    `Sadece etiketi yaz.\nMesaj: """${utterance}"""`;
  const { response } = await model.generateContent(prompt);
  const tag = response.text().trim();
  if ((INTENTS as readonly string[]).includes(tag)) return tag as Intent;
  return 'sales_query';
}

