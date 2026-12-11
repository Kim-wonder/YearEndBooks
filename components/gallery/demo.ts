import type { PublicSnapshot } from "@/types";
import type { DemoPost } from "@/lib/client/demo-gallery";

/** 데모 게시물의 첨부 표지(dataURL)를 스냅샷 cover 로 주입 */
export function withDemoCovers(s: PublicSnapshot | DemoPost): PublicSnapshot {
  if (!("demo" in s) || !s.coverData) return s;
  const data = s.coverData;
  return {
    ...s,
    items: s.items.map((it) => (data[it.categoryId] ? { ...it, cover: { type: "asset" as const, url: data[it.categoryId] } } : it)),
  };
}
