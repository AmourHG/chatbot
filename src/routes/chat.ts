import { Router } from 'express';
import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai';
import { classifyIntent } from '../services/intent.js';
import { retriveUserOrders } from '../services/rag.js';
import { getShortSummary, setShortSummary, updateSessionSummary } from '../services/memory.js';
import { searchPosts } from '../services/tools.js';
import { 
  getSessionState, 
  setSessionState, 
  markSessionResolved, 
  extractErrorCode,
  type SessionState 
} from '../services/state_manager.js';
import { orchestrateRetrieval, determineRAGSources } from '../services/rag_orchestrator.js';
import { embedAndFuseIntent } from '../services/intent_fusion.js';
import { 
  generateCacheKey, 
  getCachedRAGResults, 
  setCachedRAGResults 
} from '../services/rag_cache.js';
import { 
  logStateTransition, 
  logRAGRetrieval, 
  logToolCall, 
  logEvent 
} from '../services/event_logger.js';
import { 
  bufferMessage, 
  maybeFlushMessage, 
  checkRateLimit 
} from '../middleware/message_buffer.js';

const router = Router();
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

const searchPostsTool = {
  name: 'searchPosts',
  description: 'İlanları/postları arar. Oyun, hesap, dijital ürün, abonelik vb. aramalar için kullan.',
  parameters: {
    type: SchemaType.OBJECT,
    properties: { 
      query: { type: SchemaType.STRING, description: 'Aranacak ilan sorgusu (örn: "GTA 5", "Spotify Premium", "Discord Nitro")' }, 
      limit: { type: SchemaType.NUMBER, description: 'Maksimum sonuç sayısı' } 
    },
    required: ['query']
  }
};



const tools = [
  {
    functionDeclarations: [searchPostsTool]
  }
];

router.post('/chat', async (req, res) => {
  try {
    const { userId, sessionId, message } = req.body as { userId: string; sessionId: string; message: string };

    const isRateLimited = await checkRateLimit(userId);
    if (isRateLimited) {
      return res.status(204).end();
    }

    await bufferMessage(userId, message);
    const readyMessage = await maybeFlushMessage(userId);
    
    if (!readyMessage) {
      return res.status(204).end();
    }
    
    const finalMessage = readyMessage.trim();

    const session = await getSessionState(sessionId);
    
    if (session.state === 'resolved' && session.metadata?.autoResetOnNextMessage) {
      await setSessionState(sessionId, { 
        state: 'none',
        metadata: {},
        lastIntent: undefined 
      });
      session.state = 'none';
    }

    const rawIntent = await classifyIntent(finalMessage);
    const { finalIntent, confidence, embedding, suggestedCategory } = await embedAndFuseIntent(finalMessage, rawIntent);
    
    let nextState: SessionState = session.state;
    let contextHint = '';
    
    if (finalIntent === 'tech_support' && session.state === 'none') {
      const errorCode = extractErrorCode(finalMessage);
      if (!errorCode) {
        nextState = 'awaiting_error_detail';
        contextHint = '\n[Not: Kullanıcıdan hata kodu veya detay bekliyoruz]';
      } else {
        await setSessionState(sessionId, { 
          metadata: { errorCode },
          lastMessage: finalMessage 
        });
      }
    }
    
    if (session.state === 'awaiting_error_detail') {
      const errorCode = extractErrorCode(finalMessage);
      if (errorCode) {
        await setSessionState(sessionId, { 
          state: 'none',
          metadata: { errorCode } 
        });
        nextState = 'none';
        contextHint = `\n[Hata kodu: ${errorCode} - KB'de arama yapılıyor]`;
      }
    }

    const sources = determineRAGSources(finalIntent, session.state, finalMessage);
    const cacheKey = generateCacheKey(finalMessage, finalIntent, session.state, sources);
    
    let ragContext: string;
    let results: any[];
    let ragEmbedding: number[];
    
    const cached = await getCachedRAGResults(cacheKey);
    
    if (cached && process.env.ENABLE_RAG_CACHE !== 'false') {
      ragContext = cached.ragContext;
      results = cached.results;
      ragEmbedding = cached.embedding;
      
      await logEvent({
        eventType: 'rag_retrieved',
        sessionId,
        userId,
        timestamp: Date.now(),
        metadata: { cacheHit: true, sources }
      });
    } else {
      const ragResult = await orchestrateRetrieval(
        finalMessage, 
        finalIntent,
        session.state,
        {
          kbLimit: finalIntent === 'tech_support' ? 5 : 3,
          postsLimit: finalIntent === 'sales_query' ? 8 : 5
        }
      );
      
      ragContext = ragResult.ragContext;
      results = ragResult.results;
      ragEmbedding = ragResult.embedding;
      
      await setCachedRAGResults(cacheKey, ragContext, results, ragEmbedding);
      await logRAGRetrieval(sessionId, userId, finalMessage, sources, results.length);
    }

    const shortMemory = await getShortSummary(sessionId);
    
    let orderContext = '';
    if (finalIntent === 'order_status') {
      const orders = await retriveUserOrders(userId);
      if (orders.length > 0) {
        orderContext = '\n\n📦 Kullanıcının Satın Aldığı İlanlar:\n' + orders.map((o: any) => JSON.stringify(o, null, 2)).join('\n---\n');
      }
    }

    const systemPrompt = `Sen itemsatış.com sitesinde satış yapan bir mağazanın müşteri temsilcisiyisin Mağaza ismi SentinusStore. Türkçe konuş.\n`+
    `Kısa, net, güler yüzlü yanıt ver. Fiyat ve stok için araçları kullan.\n`+
    `Politika sorularında KB alıntılarını özetleyerek yanıtla.\n`+
    `Bilinmiyorsa uydurma; gerekirse bilgi iste.\n`+
    `Kullanıcının önceki tercihlerini mümkünse hatırla ve öneride kullan.\n`+
    `Mevcut session durumu: ${session.state}${suggestedCategory ? ' | Kategori: ' + suggestedCategory : ''}\n`+
    `Intent güven skoru: ${(confidence * 100).toFixed(1)}%`;

    const model = genAI.getGenerativeModel({
      model: process.env.GEMINI_GENERATION_MODEL || 'gemini-2.0-flash',
      systemInstruction: systemPrompt,
      tools
    });

    let userMessage = finalMessage;
    if (shortMemory) userMessage += `\n\n💭 Önceki Özet:\n${shortMemory}`;
    if (ragContext) userMessage += `\n\n${ragContext}`;
    if (orderContext) userMessage += orderContext;
    if (contextHint) userMessage += contextHint;
    
    if (session.state !== 'none') {
      userMessage += `\n\n🔄 Session Durumu: ${session.state}`;
      if (session.lastIntent) userMessage += ` (Önceki intent: ${session.lastIntent})`;
    }

    let response = await model.generateContent(userMessage);

    const functionCalls = response.response.functionCalls?.();
    if (functionCalls && functionCalls.length > 0) {
      const call = functionCalls[0];
      const name = call.name;
      const args = call.args as any;
      let toolResult: any;
      let toolSuccess = true;

      try {
        if (name === 'searchPosts') {
          toolResult = await searchPosts(args.query, args.limit ?? 10);
        } else {
          toolResult = { error: 'tool_not_found' };
          toolSuccess = false;
        }
      } catch (err: any) {
        toolResult = { error: err?.message || 'tool_execution_failed' };
        toolSuccess = false;
      }
      
      await logToolCall(sessionId, userId, name, args, toolSuccess);

      let toolResultText = '';
      if (name === 'searchPosts') {
        const posts = toolResult as any[];
        if (posts.length > 0) {
          toolResultText = 'Bulunan İlanlar:\n' + posts.map((p, i) => 
            `${i+1}. ${p.title} - ${p.price} TL (${p.category})\n   Link: ${p.link}`
          ).join('\n');
        } else {
          toolResultText = 'Aradığınız kriterlere uygun ilan bulunamadı.';
        }
      } else {
        toolResultText = JSON.stringify(toolResult, null, 2);
      }

      const followUpPrompt = `Kullanıcı sorgusu: "${finalMessage}"\n\nTool (${name}) sonucu:\n${toolResultText}\n\nBu sonuçlara göre kullanıcıya yardımcı, kısa ve net bir yanıt ver. Link varsa paylaş.`;
      
      const followUpModel = genAI.getGenerativeModel({
        model: process.env.GEMINI_GENERATION_MODEL || 'gemini-2.0-flash-exp',
        systemInstruction: systemPrompt
      });
      
      const result = await followUpModel.generateContent(followUpPrompt);
      response = result;
    }

    const finalText = response.response.text();

    if (nextState !== session.state) {
      await logStateTransition(
        sessionId,
        userId,
        session.state,
        nextState,
        `intent: ${finalIntent}`
      );
      
      await setSessionState(sessionId, { 
        state: nextState,
        lastIntent: finalIntent,
        lastMessage: finalMessage,
        lastEmbedding: embedding
      });
    } else {
      await setSessionState(sessionId, {
        lastIntent: finalIntent,
        lastMessage: finalMessage,
        lastEmbedding: embedding
      });
    }

    const resolveKeywords = ['teşekkür', 'teşekkürler', 'sağol', 'tamamdır', 'hallettim', 'çözüldü'];
    const shouldResolve = resolveKeywords.some(kw => finalMessage.toLowerCase().includes(kw));
    
    if (shouldResolve || finalIntent === 'handoff_human') {
      await markSessionResolved(sessionId);
    }

    const newSummary = await updateSessionSummary(userId, shortMemory, finalMessage, finalText);
    await setShortSummary(sessionId, newSummary);

    res.json({ 
      reply: finalText, 
      intent: finalIntent,
      rawIntent: rawIntent,
      confidence: confidence,
      sessionState: nextState,
      suggestedCategory,
      ragSourcesUsed: results.map(r => r.source).filter((v, i, a) => a.indexOf(v) === i)
    });
  } catch (err: any) {
    console.error('chat error', err);
    res.status(500).json({ error: 'internal_error', message: err?.message });
  }
});

export default router;

