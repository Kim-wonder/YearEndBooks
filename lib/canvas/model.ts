import { CATEGORY_IDS, type CategoryId } from "@/config/categories";
import type { ThemeId } from "@/config/themes";
import type { CoverPolicy, Draft, ItemStatus, PublicSnapshot } from "@/types";

/** 결산 이미지의 단일 렌더링 모델 — 미리보기·다운로드·갤러리가 모두 이 모델을 사용 (F-008) */
export interface CardItem {
  categoryId: CategoryId;
  status: ItemStatus;
  title: string | null;
  author: string | null;
  /** 동일 출처 이미지 URL(blob:, /api/...) — 없으면 자체 대체 표지 */
  coverSrc: string | null;
}

export interface CardModel {
  year: number;
  nickname: string;
  theme: ThemeId;
  items: CardItem[];
}

export function coverProxyUrl(url: string) {
  return `/api/covers/proxy?url=${encodeURIComponent(url)}`;
}

export function draftToCard(d: Draft, opts: { coverPolicy: CoverPolicy; localImages: Record<string, string> }): CardModel {
  return {
    year: d.year,
    nickname: d.nickname.trim(),
    theme: d.theme,
    items: d.items.map((it, i) => {
      const categoryId = CATEGORY_IDS[i];
      if (it.status === "selected") {
        const canCompose = opts.coverPolicy === "full" && it.book.coverPolicy === "full" && !!it.book.coverUrl;
        return {
          categoryId,
          status: "selected",
          title: it.book.title,
          author: it.book.author,
          coverSrc: canCompose ? coverProxyUrl(it.book.coverUrl!) : null,
        };
      }
      if (it.status === "manual") {
        return {
          categoryId,
          status: "manual",
          title: it.title,
          author: it.author,
          coverSrc: it.localImageId ? (opts.localImages[it.localImageId] ?? null) : null,
        };
      }
      return { categoryId, status: it.status, title: null, author: null, coverSrc: null };
    }),
  };
}

export function snapshotToCard(s: PublicSnapshot): CardModel {
  return {
    year: s.year,
    nickname: s.nickname,
    theme: s.theme,
    items: CATEGORY_IDS.map((categoryId) => {
      const it = s.items.find((x) => x.categoryId === categoryId);
      if (!it) return { categoryId, status: "empty", title: null, author: null, coverSrc: null };
      const url = it.cover?.type === "remote" || it.cover?.type === "asset" ? (it.cover.url ?? null) : null;
      return { categoryId, status: it.status, title: it.title, author: it.author, coverSrc: url };
    }),
  };
}

/** 결과 이미지에서 원격 표지를 쓰지 못하는 칸 (UI 외부 안내용) */
export function placeholderNoticeCategories(d: Draft, coverPolicy: CoverPolicy): CategoryId[] {
  return d.items.flatMap((it, i) =>
    it.status === "selected" && it.book.coverUrl && !(coverPolicy === "full" && it.book.coverPolicy === "full") ? [CATEGORY_IDS[i]] : [],
  );
}
