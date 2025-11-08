import fetch from 'node-fetch';
import { retrievePosts } from './rag.js';

export type Post = { id: string; title: string; price: number; category: string; type: string; description: string; url: string; link: string };



export async function searchPosts(query: string, limit = 10): Promise<Post[]> {
  try {
    const posts = await retrievePosts(query, limit);
    return posts;
  } catch (err) {
    console.error('searchPosts error:', err);
    return [];
  }
}

