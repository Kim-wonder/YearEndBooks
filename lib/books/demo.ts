import type { BookProvider, RawBook } from "./types";

// 데모 모드 전용 샘플 도서 (기존 HTML 프로토타입 목록). 운영 모드에서는 사용되지 않는다.
export const DEMO_BOOKS: Array<[string, string]> = [
  ["2100년 12월 31일", "길상효 외 3인"],
  ["마당을 나온 암탉", "황선미"],
  ["있으려나 서점", "요시타케 신스케"],
  ["지구에서 한아뿐", "정세랑"],
  ["페인트", "이희영"],
  ["순례 주택", "유은실"],
  ["어서 오세요, 휴남동 서점입니다", "황보름"],
  ["작별인사", "김영하"],
  ["불편한 편의점", "김호연"],
  ["아몬드", "손원평"],
  ["모순", "양귀자"],
  ["데미안", "헤르만 헤세"],
  ["채식주의자", "한강"],
];

export function demoRawBooks(): RawBook[] {
  return DEMO_BOOKS.map(([title, author], i) => ({
    source: "demo",
    sourceBookId: `demo-${i + 1}`,
    isbn: null,
    title,
    author,
    publisher: null,
    publishDate: null,
    coverUrl: null,
    link: null,
  }));
}

export const demoProvider: BookProvider = {
  id: "demo",
  async search(q) {
    const needle = q.q.toLowerCase().replace(/\s+/g, "");
    const all = demoRawBooks().filter((b) => `${b.title}${b.author}`.toLowerCase().replace(/\s+/g, "").includes(needle));
    const size = 10;
    const items = all.slice((q.page - 1) * size, q.page * size);
    return { items, page: q.page, hasNext: q.page * size < all.length, total: all.length };
  },
};
