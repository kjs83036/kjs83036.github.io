import { getCollection } from 'astro:content';
import { today } from './today';

/** 발행일이 된 글만 최신순으로 돌려준다. 글을 읽는 곳은 모두 이 함수를 쓴다. */
export async function getPublishedPosts() {
  const limit = today();
  const posts = await getCollection('posts', ({ data }) => data.publishDate <= limit);
  return posts.sort(
    (a, b) => b.data.publishDate.localeCompare(a.data.publishDate) || a.id.localeCompare(b.id),
  );
}
