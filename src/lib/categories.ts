/** 글에 쓰는 카테고리 이름과 주소. 카테고리를 늘리거나 이름을 바꿀 때는 여기만 고친다. */
export const categories = {
  '보안': 'security',
  '컴퓨터 비전': 'computer-vision',
  '프로그래밍': 'programming',
  '인공지능': 'ai',
  '데이터 분석': 'data-analysis',
} as const;

export type Category = keyof typeof categories;
export const categoryNames = Object.keys(categories) as [Category, ...Category[]];
export const categoryPath = (name: Category) => `/categories/${categories[name]}/`;
