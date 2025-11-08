import { readFileSync } from 'fs';
import { join } from 'path';
import {pool} from '../db/pool.js';

interface Post {
  Id: string;
  CategoryId: string;
  UserId: string;
  Pinned: string;
  Featured: string;
  Title: string;
  Price: string;
  Description: string;
  Url: string;
  categoryName: string;
  TypeName: string;
  postType: string;
  CategoryImage: string;
  categorySeo: string;
  postSeo: string;
}

interface PostsData {
  success: boolean;
  mobile_check: boolean;
  posts: Post[];
}

async function importPosts() {
  try {
    console.log('📖 JSON dosyası okunuyor...');
    
    // JSON dosyasını oku
    const jsonPath = join(process.cwd(), 'posts.json');
    const fileContent = readFileSync(jsonPath, 'utf-8');
    const data: PostsData = JSON.parse(fileContent);
    
    console.log(`✅ ${data.posts.length} adet post bulundu`);
    
    // Veritabanı bağlantısını kontrol et
    const client = await pool.connect();
    
    try {
      console.log('🗄️  Veritabanına bağlanıldı');
      
      // Transaction başlat
      await client.query('BEGIN');
      
      let insertedCount = 0;
      let skippedCount = 0;
      
      // Her post'u ekle
      for (const post of data.posts) {
        try {
          const query = `
            INSERT INTO posts (
              id, category_id, user_id, pinned, featured,
              title, price, description, url,
              category_name, type_name, post_type,
              category_image, category_seo, post_seo
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
            ON CONFLICT (id) DO UPDATE SET
              category_id = EXCLUDED.category_id,
              user_id = EXCLUDED.user_id,
              pinned = EXCLUDED.pinned,
              featured = EXCLUDED.featured,
              title = EXCLUDED.title,
              price = EXCLUDED.price,
              description = EXCLUDED.description,
              url = EXCLUDED.url,
              category_name = EXCLUDED.category_name,
              type_name = EXCLUDED.type_name,
              post_type = EXCLUDED.post_type,
              category_image = EXCLUDED.category_image,
              category_seo = EXCLUDED.category_seo,
              post_seo = EXCLUDED.post_seo
          `;
          
          const values = [
            post.Id,
            post.CategoryId,
            post.UserId,
            post.Pinned,
            post.Featured,
            post.Title,
            parseFloat(post.Price) || 0,
            post.Description,
            post.Url,
            post.categoryName,
            post.TypeName,
            post.postType,
            post.CategoryImage,
            post.categorySeo,
            post.postSeo
          ];
          
          await client.query(query, values);
          insertedCount++;
          
          if (insertedCount % 100 === 0) {
            console.log(`📝 ${insertedCount} post işlendi...`);
          }
        } catch (err) {
          console.error(`❌ Post ${post.Id} eklenirken hata:`, err);
          skippedCount++;
        }
      }
      
      // Transaction'ı tamamla
      await client.query('COMMIT');
      
      console.log('\n✨ Import tamamlandı!');
      console.log(`✅ Eklenen/Güncellenen: ${insertedCount}`);
      console.log(`⏭️  Atlanan: ${skippedCount}`);
      console.log(`📊 Toplam: ${data.posts.length}`);
      
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    
    // Bağlantı havuzunu kapat
    await pool.end();
    
  } catch (error) {
    console.error('❌ Import sırasında hata:', error);
    process.exit(1);
  }
}

// Scripti çalıştır
importPosts().then(() => {
  console.log('✅ Script başarıyla tamamlandı');
  process.exit(0);
});


