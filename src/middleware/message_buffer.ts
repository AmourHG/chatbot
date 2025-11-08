import Redis from 'ioredis';
import { logEvent } from '../services/event_logger.js';

const redis = new Redis(process.env.REDIS_URL!);

const DEFAULT_BUFFER_TTL = 3;

const flushCallbacks = new Map<string, (userId: string, combinedMessage: string) => void>();

const flushTimers = new Map<string, NodeJS.Timeout>();

const MAX_MESSAGES_PER_MINUTE = 20;

export function registerFlushCallback(
  userId: string,
  callback: (userId: string, combinedMessage: string) => void
): void {
  flushCallbacks.set(userId, callback);
}

export function unregisterFlushCallback(userId: string): void {
  flushCallbacks.delete(userId);
  
  const timer = flushTimers.get(userId);
  if (timer) {
    clearTimeout(timer);
    flushTimers.delete(userId);
  }
}

export async function bufferMessage(
  userId: string, 
  message: string,
  adaptiveTTL: boolean = true
): Promise<string> {
  const key = `msg_buffer:${userId}`;
  const existing = (await redis.get(key)) || '';
  
  const newBuffer = existing ? `${existing} ${message}` : message;
  
  let ttl = DEFAULT_BUFFER_TTL;
  if (adaptiveTTL) {
    const wordCount = message.split(/\s+/).length;
    if (wordCount < 5) {
      ttl = 3;
    } else if (wordCount < 10) {
      ttl = 2;
    } else {
      ttl = 1;
    }
  }
  
  await redis.setex(key, ttl, newBuffer);
  
  await logEvent({
    eventType: 'message_buffered',
    sessionId: userId,
    userId,
    timestamp: Date.now(),
    metadata: {
      partial: message.substring(0, 50),
      wordCount: message.split(/\s+/).length,
      bufferTTL: ttl,
      bufferLength: newBuffer.length
    }
  });
  
  scheduleAutoFlush(userId, ttl);
  
  return newBuffer;
}

function scheduleAutoFlush(userId: string, ttlSeconds: number): void {
  const existingTimer = flushTimers.get(userId);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }
  
  const timerMs = Math.max((ttlSeconds * 1000) - 100, 100);
  const timer = setTimeout(async () => {
    const callback = flushCallbacks.get(userId);
    
    if (!callback) {
      flushTimers.delete(userId);
      return;
    }
    
    const key = `msg_buffer:${userId}`;
    const combinedMessage = await redis.get(key);
    
    if (combinedMessage) {
      await redis.del(key);
      
      await logEvent({
        eventType: 'message_combined',
        sessionId: userId,
        userId,
        timestamp: Date.now(),
        metadata: {
          combinedText: combinedMessage.substring(0, 100),
          totalLength: combinedMessage.length,
          wordCount: combinedMessage.split(/\s+/).length,
          autoFlushed: true
        }
      });
      
      callback(userId, combinedMessage);
    }
    
    flushTimers.delete(userId);
  }, timerMs);
  
  flushTimers.set(userId, timer);
}

export async function maybeFlushMessage(userId: string): Promise<string | null> {
  const key = `msg_buffer:${userId}`;
  
  const ttl = await redis.ttl(key);
  
  if (ttl > 0) {
    return null;
  }
  
  const combined = await redis.get(key);
  
  if (combined) {
    await redis.del(key);
    
    await logEvent({
      eventType: 'message_combined',
      sessionId: userId,
      userId,
      timestamp: Date.now(),
      metadata: {
        combinedText: combined.substring(0, 100),
        totalLength: combined.length,
        wordCount: combined.split(/\s+/).length
      }
    });
  }
  
  return combined;
}

export async function checkRateLimit(userId: string): Promise<boolean> {
  const rateKey = `rate:${userId}`;
  
  const count = await redis.incr(rateKey);
  
  if (count === 1) {
    await redis.expire(rateKey, 60);
  }
  
  if (count > MAX_MESSAGES_PER_MINUTE) {
    await logEvent({
      eventType: 'rate_limited',
      sessionId: userId,
      userId,
      timestamp: Date.now(),
      metadata: {
        messageCount: count,
        limit: MAX_MESSAGES_PER_MINUTE,
        action: 'dropped'
      }
    });
    
    return true;
  }
  
  return false;
}

