import type { CoverPolicy, PublicSnapshot } from "@/types";

/**
 * 공개 응답용 스냅샷 가공: 표지 참조를 서버의 제한된 경로로 치환한다.
 *  - asset  → /api/gallery/{id}/covers/{categoryId}  (공개 상태일 때만 응답)
 *  - remote → 현재 표지 정책이 full 일 때만 /api/covers/proxy 경유, 아니면 대체표지
 */
export function decorateSnapshot(s: PublicSnapshot, policy: CoverPolicy): PublicSnapshot {
  return {
    ...s,
    items: s.items.map((it) => {
      if (it.cover?.type === "asset") {
        return { ...it, cover: { type: "asset", url: `/api/gallery/${s.reviewId}/covers/${it.categoryId}` } };
      }
      if (it.cover?.type === "remote") {
        return policy === "full"
          ? { ...it, cover: { type: "remote", url: `/api/covers/proxy?url=${encodeURIComponent(it.cover.url)}` } }
          : { ...it, cover: { type: "placeholder" } };
      }
      return { ...it, cover: { type: "placeholder" } };
    }),
  };
}
