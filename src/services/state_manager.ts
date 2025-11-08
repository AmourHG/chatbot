import Redis from 'ioredis';

const redis = new Redis(process.env.REDIS_URL!);

export type SessionState = 
  | 'none'
  | 'awaiting_error_detail'
  | 'awaiting_product_choice'
  | 'awaiting_confirmation'
  | 'resolved';

export interface SessionData {
  sessionId: string;
  state: SessionState;
  lastIntent?: string;
  lastMessage?: string;
  lastEmbedding?: number[];
  metadata?: Record<string, any>;
  createdAt?: number;
  updatedAt?: number;
}

const SESSION_TTL = 60 * 60 * 24;

export async function getSessionState(sessionId: string): Promise<SessionData> {
  const key = `session:${sessionId}:state`;
  const data = await redis.get(key);
  
  if (!data) {
    return {
      sessionId,
      state: 'none',
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }
  
  return JSON.parse(data) as SessionData;
}

export async function setSessionState(
  sessionId: string, 
  updates: Partial<Omit<SessionData, 'sessionId'>>
): Promise<void> {
  const key = `session:${sessionId}:state`;
  const current = await getSessionState(sessionId);
  
  const updated: SessionData = {
    ...current,
    ...updates,
    sessionId,
    updatedAt: Date.now()
  };
  
  await redis.setex(key, SESSION_TTL, JSON.stringify(updated));
}

export async function markSessionResolved(sessionId: string): Promise<void> {
  await setSessionState(sessionId, { 
    state: 'resolved',
    metadata: { autoResetOnNextMessage: true }
  });
}

export function extractErrorCode(message: string): string | null {
  const httpMatch = message.match(/\b[45]\d{2}\b/);
  if (httpMatch) return httpMatch[0];
  
  const winMatch = message.match(/0x[0-9A-Fa-f]{8}/);
  if (winMatch) return winMatch[0];
  
  const errMatch = message.match(/(?:error|err|hata)[:\s]*(\d+)/i);
  if (errMatch) return errMatch[1];
  
  return null;
}

