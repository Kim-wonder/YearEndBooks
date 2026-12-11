import { categoryLabel } from "@/config/categories";
import type { CardItem } from "@/lib/canvas/model";

/** 캔버스 이미지의 텍스트 대안 — 스크린리더 및 전체 제목 확인용 (SRD §9) */
export function ItemTextList({ items, heading = "결산 도서 목록", links }: { items: CardItem[]; heading?: string; links?: (string | null)[] }) {
  return (
    <section aria-label={heading} className="mt-3">
      <h3 className="mb-1 text-sm font-bold">{heading}</h3>
      <ol className="divide-y divide-line text-sm">
        {items.map((it, i) => (
          <li key={it.categoryId} className="flex gap-2 py-2">
            <span className="w-[42%] shrink-0 text-muted">{categoryLabel(it.categoryId)}</span>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {it.status === "selected" || it.status === "manual" ? (
                <>
                  <strong>{it.title}</strong>
                  {it.author && <span className="text-muted"> · {it.author}</span>}
                  {links?.[i] && (
                    <>
                      {" "}
                      <a href={links[i]!} target="_blank" rel="noopener noreferrer" className="text-xs underline">
                        상세
                      </a>
                    </>
                  )}
                </>
              ) : it.status === "skipped" ? (
                "해당 없음"
              ) : (
                <span className="text-muted">비어 있음</span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
