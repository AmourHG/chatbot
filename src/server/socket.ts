import { Server, Socket } from 'socket.io';
import http from 'http';
import { processChatMessage } from '../services/chat_pipeline.js';
import { logEvent } from '../services/event_logger.js';
import { registerFlushCallback, unregisterFlushCallback } from '../middleware/message_buffer.js';

const userConnections = new Map<string, Socket>();

export function initializeSocketServer(server: http.Server) {
  const io = new Server(server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  io.on('connection', (socket: Socket) => {
    let userId: string | null = null;
    let sessionId: string | null = null;

    socket.on('identify', (payload: { userId: string; sessionId: string }) => {
      userId = payload.userId;
      sessionId = payload.sessionId;
      
      if (userId) {
        userConnections.set(userId, socket);
      }
      
      registerFlushCallback(userId, async (userId, combinedMessage) => {
        try {
          socket.emit('bot_typing', { typing: true });
          
          const response = await processChatMessage(userId, sessionId!, combinedMessage, true);
          
          socket.emit('bot_typing', { typing: false });
          
          if (response && !response.buffered && !response.rateLimited) {
            socket.emit('bot_reply', response);
          }
        } catch (error: any) {
          socket.emit('bot_typing', { typing: false });
          socket.emit('bot_reply', {
            reply: 'Üzgünüm, bir hata oluştu.',
            intent: 'error',
            sessionState: 'none',
            ragSourcesUsed: []
          });
        }
      });
      
      socket.emit('connected', { 
        message: 'WebSocket bağlantısı başarılı!',
        userId,
        sessionId
      });
      
      logEvent({
        eventType: 'session_created',
        sessionId: sessionId!,
        userId: userId!,
        timestamp: Date.now(),
        metadata: {
          socketId: socket.id,
          transport: 'websocket'
        }
      });
    });

    socket.on('user_message', async (payload: { userId: string; sessionId: string; message: string }) => {
      try {
        const { userId, sessionId, message } = payload;
        
        socket.emit('bot_typing', { typing: true });
        
        const response = await processChatMessage(userId, sessionId, message);
        
        socket.emit('bot_typing', { typing: false });
        
        if (!response) {
          return;
        }
        
        if (response.rateLimited) {
          socket.emit('rate_limited', {
            message: 'Çok fazla mesaj gönderdiniz. Lütfen bir dakika bekleyin.'
          });
          return;
        }
        
        if (response.buffered) {
          return;
        }
        
        socket.emit('bot_reply', response);
        
      } catch (error: any) {
        socket.emit('bot_typing', { typing: false });
        socket.emit('bot_reply', {
          reply: 'Üzgünüm, bir hata oluştu. Lütfen tekrar deneyin.',
          intent: 'error',
          sessionState: 'none',
          ragSourcesUsed: [],
          error: true
        });
        
        logEvent({
          eventType: 'error_occurred',
          sessionId: payload.sessionId,
          userId: payload.userId,
          timestamp: Date.now(),
          metadata: {
            error: error.message,
            stack: error.stack
          }
        });
      }
    });

    socket.on('disconnect', () => {
      if (userId) {
        userConnections.delete(userId);
        unregisterFlushCallback(userId);
      }
      
      if (sessionId && userId) {
        logEvent({
          eventType: 'session_resolved',
          sessionId,
          userId,
          timestamp: Date.now(),
          metadata: {
            socketId: socket.id,
            reason: 'disconnect'
          }
        });
      }
    });

    socket.on('error', (error) => {
      console.error('Socket error:', error);
    });
  });

  return io;
}

export function sendToUser(userId: string, event: string, data: any): boolean {
  const socket = userConnections.get(userId);
  
  if (socket && socket.connected) {
    socket.emit(event, data);
    return true;
  }
  
  return false;
}

export function broadcastToAll(event: string, data: any): void {
  for (const [userId, socket] of userConnections.entries()) {
    if (socket.connected) {
      socket.emit(event, data);
    }
  }
}

export function getActiveConnections(): number {
  return userConnections.size;
}

