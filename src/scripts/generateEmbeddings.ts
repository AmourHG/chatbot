import 'dotenv/config';
import { pool } from '../db/pool.js';
import { embed } from '../services/embeddings.js';

// Retry mekanizması ile embedding oluştur
async function embedWithRetry(text: string, maxRetries = 3): Promise<number[]> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await embed(text);
    } catch (err) {
      if (i === maxRetries - 1) throw err;
      
      const waitTime = Math.pow(2, i) * 1000; // Exponential backoff
      console.log(`⏳ Tekrar deneniyor (${i + 1}/${maxRetries})... ${waitTime}ms bekleniyor`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
  }
  throw new Error('Max retry reached');
}

async function generateEmbeddings() {
  try {
    console.log('🚀 Post embeddingleri oluşturuluyor...');
    console.log('⚠️  Bu işlem uzun sürebilir, lütfen bekleyin...\n');
    
    const client = await pool.connect();
    
    try {
      // Embedding olmayan postları al
      const result = await client.query(
        'SELECT id, title, description, category_name, type_name FROM posts WHERE embedding IS NULL ORDER BY id'
      );
      
      console.log(`📊 ${result.rows.length} adet post için embedding oluşturulacak\n`);
      
      if (result.rows.length === 0) {
        console.log('✅ Tüm postlar için embedding mevcut!');
        return;
      }
      
      let processed = 0;
      let failed = 0;
      const startTime = Date.now();
      
      for (const post of result.rows) {
        try {
          // Text oluştur (HTML entity'leri olduğu gibi bırak, Gemini anlayabilir)
          const text = `${post.title} ${post.category_name || ''} ${post.type_name || ''} ${post.description || ''}`.trim();
          
          // Çok uzun metinleri kısalt (Gemini limit: ~10k karakter)
          const truncatedText = text.length > 8000 ? text.substring(0, 8000) + '...' : text;
          
          // Retry ile embedding oluştur
          const embedding = await embedWithRetry(truncatedText);
          
          // Veritabanına kaydet
          await client.query(
            'UPDATE posts SET embedding = $1 WHERE id = $2',
            [`[${embedding.join(',')}]`, post.id]
          );
          
          processed++;
          
          if (processed % 10 === 0) {
            const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
            const rate = (processed / (Date.now() - startTime) * 1000).toFixed(2);
            console.log(`📝 ${processed}/${result.rows.length} işlendi (${rate} post/sn, ${elapsed}s geçti)`);
          }
          
          // Rate limiting: Gemini API için 1 saniyede 15 istek limiti var
          await new Promise(resolve => setTimeout(resolve, 200));
          
        } catch (err: any) {
          console.error(`❌ Post ${post.id} için embedding oluşturulamadı:`, err.message || err);
          failed++;
        }
      }
      
      const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);
      
      console.log('\n✨ Embedding oluşturma tamamlandı!');
      console.log(`✅ Başarılı: ${processed}/${result.rows.length}`);
      console.log(`❌ Başarısız: ${failed}`);
      console.log(`⏱️  Toplam süre: ${totalTime}s`);
      
    } finally {
      client.release();
    }
    
    await pool.end();
    
  } catch (error) {
    console.error('❌ Hata:', error);
    process.exit(1);
  }
}

generateEmbeddings().then(() => {
  console.log('\n✅ Script tamamlandı');
  process.exit(0);
});

