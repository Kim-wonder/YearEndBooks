import { CATEGORY_IDS } from "@/config/categories";
import { isThemeId, DEFAULT_THEME } from "@/config/themes";
import type { Draft, DraftItem } from "@/types";
import { createDraft } from "./model";

/** GET /api/me/review 응답 (서버 초안) */
export interface ServerReview {
  reviewId: string;
  year: number;
  theme: string;
  revision: number;
  nickname: string | null;
  isPublic: boolean;
  publishedAt: string | null;
  publishedRevision: number | null;
  items: Array<{
    categoryId: string;
    status: DraftItem["status"];
    bookId: string | null;
    book: {
      source: string;
      sourceBookId: string | null;
      isbn: string | null;
      title: string;
      author: string | null;
      publisher: string | null;
      publishDate: string | null;
      coverUrl: string | null;
      coverPolicy: "none" | "display" | "full";
      link: string | null;
    } | null;
    title: string | null;
    author: string | null;
    coverAssetId: string | null;
  }>;
}

export function serverReviewToDraft(r: ServerReview, uid: string): Draft {
  const d = createDraft(r.year, uid);
  const items: DraftItem[] = CATEGORY_IDS.map((cat) => {
    const it = r.items?.find((x) => x.categoryId === cat);
    if (!it) return { status: "empty" };
    if (it.status === "selected" && it.book && it.bookId) {
      return { status: "selected", book: { ...it.book, bookId: it.bookId, token: "" } };
    }
    if (it.status === "manual" && it.title) {
      return { status: "manual", title: it.title, author: it.author, localImageId: null, coverAssetId: it.coverAssetId, uploadedFrom: null };
    }
    if (it.status === "skipped") return { status: "skipped" };
    return { status: "empty" };
  });
  return {
    ...d,
    nickname: r.nickname ?? "",
    theme: isThemeId(r.theme) ? r.theme : DEFAULT_THEME,
    items,
    reviewId: r.reviewId,
    serverRevision: r.revision,
    localRevision: 1,
    publishedLocalRevision: r.isPublic && r.publishedRevision === r.revision ? 1 : r.isPublic ? 0 : null,
    publishedAt: r.isPublic ? r.publishedAt : null,
  };
}

/** PUT /api/me/review 요청 본문 */
export function draftToServerInput(d: Draft) {
  return {
    year: d.year,
    nickname: d.nickname.trim(),
    theme: d.theme,
    revision: d.serverRevision,
    items: d.items.map((it, i) => {
      const categoryId = CATEGORY_IDS[i];
      switch (it.status) {
        case "selected":
          return { categoryId, status: "selected", bookId: it.book.bookId };
        case "manual":
          return { categoryId, status: "manual", title: it.title, author: it.author, coverAssetId: it.coverAssetId };
        default:
          return { categoryId, status: it.status };
      }
    }),
  };
}
