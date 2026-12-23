import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { categoryNames } from './lib/categories';

// 따옴표 없는 YAML 날짜는 Date 로 읽히므로 문자열로 맞춘다.
const calendarDate = z.preprocess(
  (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value),
  z.string().refine(
    (value) => {
      const parsed = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    },
    { message: 'YYYY-MM-DD 형식의 실제 날짜여야 한다' },
  ),
);

const posts = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/posts' }),
  schema: z.strictObject({
    title: z.string().min(1),
    publishDate: calendarDate,
    category: z.enum(categoryNames).optional(), // 없으면 전체 목록에만 나온다.
    tags: z.array(z.string().min(1)),
    sourceIds: z.array(z.string().regex(/^S-\d{4,}$/)).min(1),
    summary: z.string().min(1),
  }),
});

export const collections = { posts };
