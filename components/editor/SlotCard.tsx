"use client";
import { CoverThumb } from "@/components/ui/CoverThumb";
import type { DraftItem } from "@/types";

export function SlotCard({
  label,
  item,
  coverSrc,
  onOpen,
  index,
}: {
  label: string;
  item: DraftItem;
  coverSrc: string | null;
  onOpen: () => void;
  index: number;
}) {
  const title = item.status === "selected" ? item.book.title : item.status === "manual" ? item.title : null;
  const author = item.status === "selected" ? item.book.author : item.status === "manual" ? item.author : null;
  const stateText = item.status === "skipped" ? "해당 없음" : item.status === "empty" ? "도서 추가" : title;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid={`slot-${index}`}
      data-status={item.status}
      aria-label={`${label}: ${stateText}${author ? `, ${author}` : ""}`}
      className="flex min-h-[150px] min-w-0 flex-col items-center justify-between gap-1.5 overflow-hidden rounded-xl border border-[#deded2] bg-card px-1 py-2.5 text-center transition hover:border-[#62866b] sm:min-h-[172px] sm:px-2"
    >
      <span className="flex min-h-8 items-center text-[10.5px] font-bold leading-tight text-[#6e5a2f] [word-break:keep-all] sm:text-xs">{label}</span>
      {item.status === "selected" || item.status === "manual" ? (
        <CoverThumb src={coverSrc} title={title ?? ""} author={author} size="sm" />
      ) : (
        <span
          aria-hidden
          className={`grid h-[60px] w-[44px] place-items-center rounded-[3px] border border-dashed text-2xl ${item.status === "skipped" ? "border-[#b9b9ad] text-[#8a8d84]" : "border-[#a8b4a4] text-[#4f6b57]"}`}
        >
          {item.status === "skipped" ? "—" : "+"}
        </span>
      )}
      <span className="line-clamp-2 min-h-[1.25em] w-full text-[11px] font-bold leading-tight [overflow-wrap:anywhere] sm:text-xs">
        {stateText}
      </span>
      {author ? <span className="line-clamp-1 w-full text-[10px] text-muted sm:text-[11px]">{author}</span> : <span className="h-3" />}
    </button>
  );
}
