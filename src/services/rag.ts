import { pool } from '../db/pool.js';
import { embed } from './embeddings.js';

export async function retrieveKB(query: string, k = 5) {
  const v = await embed(query);
  const vectorStr = `[${v.join(',')}]`;
  const { rows } = await pool.query(
    'SELECT id, title, body FROM kb ORDER BY embedding <-> $1 LIMIT $2',
    [vectorStr, k]
  );
  return rows.map((r: any) => `Başlık: ${r.title}\n${r.body}`);
}

export async function retriveUserOrders(userId: string) {
return [
  {

    "StockValue": "1ecd5-42071-86149",

    "State": "1",
    "Price": "29.90",
    "Datetime": "2025-08-31 02:28:08",
    "Title": "Capcut Pro 1 Aylık Premıum + Sorunsuz",
    "CategoryName": "Capcut",
    "AdvertImage": "https://cdn.itemsatis.com/uploads/post_images/capcut-pro-1-aylik-premium-sorunsuz-37337333.png",
    "TypeName": "Hesap",
    "StateText": "Sipariş teslim edildi",
    "itsSold": false,
    "itsBuy": true,
    "postUrl": "/capcut/capcut-pro-1-aylik-premium-sorunsuz-3097158.html",
    "Datas": { "pKey": 0, "pValue": 0 },
    "ReviewData": null,
    "NotificationId": 0,
    "NotificationType": ""
  }
];
}

export async function retrievePosts(query: string, k = 10) {
  const v = await embed(query);
  const vectorStr = `[${v.join(',')}]`;
  const { rows } = await pool.query(
    `SELECT id, title, price, description, category_name, type_name, url, post_seo 
     FROM posts 
     WHERE embedding IS NOT NULL 
     ORDER BY embedding <-> $1 
     LIMIT $2`,
    [vectorStr, k]
  );
  return rows.map((r: any) => ({
    id: r.id,
    title: r.title,
    price: r.price,
    category: r.category_name,
    type: r.type_name,
    description: r.description?.substring(0, 200) + '...',
    url: r.url,
    link: `https://itemsatis.com/${r.post_seo}`
  }));
}

