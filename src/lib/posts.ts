import { getCollection } from 'astro:content';

/** 한국 시간 기준 오늘(YYYY-MM-DD). BUILD_DATE 는 예약 발행을 시험할 때만 쓴다. */
function today(): string {
  const override = process.env.BUILD_DATE;
  if (override) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(override)) throw new Error(`BUILD_DATE 형식 오류: ${override}`);
    return override;
  }
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 발행일이 된 글만 최신순으로 돌려준다. 글을 읽는 곳은 모두 이 함수를 쓴다. */
export async function getPublishedPosts() {
  const limit = today();
  const posts = await getCollection('posts', ({ data }) => data.publishDate <= limit);
  return posts.sort(
    (a, b) => b.data.publishDate.localeCompare(a.data.publishDate) || a.id.localeCompare(b.id),
  );
}
