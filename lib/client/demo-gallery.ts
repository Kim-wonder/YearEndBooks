"use client";
// 데모 모드 전용 갤러리: 이 브라우저의 localStorage 에만 저장되며 다른 기기와 공유되지 않는다.
import { CATEGORY_IDS } from "@/config/categories";
import type { PublicSnapshot, SnapshotItem } from "@/types";
import { DEMO_BOOKS } from "@/lib/books/demo";

const KEY = "rw:demo:posts";

export interface DemoPost extends PublicSnapshot {
  demo: true;
  own: boolean;
  /** 데모 전용: 직접 첨부 표지 축소본 (dataURL) */
  coverData?: Record<string, string>;
}

export function readDemoPosts(): DemoPost[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((p) => p && typeof p.reviewId === "string") : [];
  } catch {
    return [];
  }
}

export function writeDemoPosts(posts: DemoPost[]) {
  localStorage.setItem(KEY, JSON.stringify(posts));
}

function sample(id: string, nickname: string, theme: PublicSnapshot["theme"], picks: Array<number | "skip" | null>): DemoPost {
  const items: SnapshotItem[] = CATEGORY_IDS.map((categoryId, i) => {
    const p = picks[i];
    if (p === "skip") return { categoryId, status: "skipped", title: null, author: null, publisher: null, isbn: null, source: null, link: null, cover: { type: "placeholder" } };
    if (p == null) return { categoryId, status: "empty", title: null, author: null, publisher: null, isbn: null, source: null, link: null, cover: { type: "placeholder" } };
    const [title, author] = DEMO_BOOKS[p];
    return { categoryId, status: "selected", title, author, publisher: null, isbn: null, source: "demo", link: null, cover: { type: "placeholder" } };
  });
  return {
    schemaVersion: 1,
    reviewId: id,
    year: 2026,
    nickname,
    theme,
    bookCount: items.filter((i) => i.status === "selected").length,
    publishedAt: "2026-12-01T09:00:00.000Z",
    items,
    demo: true,
    own: false,
  };
}

export const DEMO_EXAMPLES: DemoPost[] = [
  sample("demo-example-1", "책읽는 밤", "paper", [10, 11, 8, 9, 12, null, 6, 3, 7]),
  sample("demo-example-2", "겨울서재", "night", [2, 1, 7, 4, 3, "skip", 5, 6, 10]),
];
