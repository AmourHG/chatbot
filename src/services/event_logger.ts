import { pool } from '../db/pool.js';
import Redis from 'ioredis';

const redis = new Redis(process.env.REDIS_URL!);

export type EventType = 
  | 'session_created'
  | 'state_transition'
  | 'intent_classified'
  | 'rag_retrieved'
  | 'tool_called'
  | 'session_resolved'
  | 'error_occurred'
  | 'message_buffered'
  | 'message_combined'
  | 'rate_limited';

export interface EventLog {
  eventType: EventType;
  sessionId: string;
  userId?: string;
  timestamp: number;
  metadata?: Record<string, any>;
}

export async function logEvent(event: EventLog): Promise<void> {
  try {
    const eventWithTimestamp: EventLog = {
      ...event,
      timestamp: event.timestamp || Date.now()
    };

    const redisKey = `events:${event.sessionId}`;
    await redis.zadd(
      redisKey, 
      eventWithTimestamp.timestamp, 
      JSON.stringify(eventWithTimestamp)
    );
    
    await redis.zremrangebyrank(redisKey, 0, -101);
    await redis.expire(redisKey, 60 * 60 * 24 * 7);

    if (process.env.ENABLE_EVENT_DB_LOGGING === 'true') {
      await pool.query(
        `INSERT INTO events (session_id, user_id, event_type, metadata, created_at) 
         VALUES ($1, $2, $3, $4, to_timestamp($5 / 1000.0))
         ON CONFLICT DO NOTHING`,
        [
          event.sessionId, 
          event.userId || null, 
          event.eventType, 
          JSON.stringify(event.metadata || {}),
          eventWithTimestamp.timestamp
        ]
      ).catch(err => {
        if (err.code !== '42P01') {
          console.warn('Event DB logging failed:', err.message);
        }
      });
    }
  } catch (err) {
    console.error('Failed to log event:', err);
  }
}

export async function logStateTransition(
  sessionId: string,
  userId: string,
  fromState: string,
  toState: string,
  trigger?: string
): Promise<void> {
  await logEvent({
    eventType: 'state_transition',
    sessionId,
    userId,
    timestamp: Date.now(),
    metadata: {
      fromState,
      toState,
      trigger
    }
  });
}

export async function logRAGRetrieval(
  sessionId: string,
  userId: string,
  query: string,
  sources: string[],
  resultCount: number
): Promise<void> {
  await logEvent({
    eventType: 'rag_retrieved',
    sessionId,
    userId,
    timestamp: Date.now(),
    metadata: {
      query: query.substring(0, 100),
      sources,
      resultCount
    }
  });
}

export async function logToolCall(
  sessionId: string,
  userId: string,
  toolName: string,
  args: Record<string, any>,
  success: boolean
): Promise<void> {
  await logEvent({
    eventType: 'tool_called',
    sessionId,
    userId,
    timestamp: Date.now(),
    metadata: {
      toolName,
      args,
      success
    }
  });
}

