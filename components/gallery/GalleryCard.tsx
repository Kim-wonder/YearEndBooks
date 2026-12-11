"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PublicSnapshot } from "@/types";
import type { DemoPost } from "@/lib/client/demo-gallery";
import { snapshotToCard } from "@/lib/canvas/model";
import { renderCard } from "@/lib/canvas/render";
import { withDemoCovers } from "./demo";

/** 스냅샷 데이터로 썸네일을 다시 그린다 (서버에 PNG 를 저장하지 않음). 화면에 들어올 때 지연 렌더 */
export function GalleryCard({ snapshot }: { snapshot: PublicSnapshot | DemoPost }) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const isDemo = "demo" in snapshot;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let url: string | null = null;
    let done = false;
    const io = new IntersectionObserver(
      async (entries) => {
        if (done || !entries.some((e) => e.isIntersecting)) return;
        done = true;
        io.disconnect();
        const c = document.createElement("canvas");
        const r = await renderCard(c, snapshotToCard(withDemoCovers(snapshot)), { scale: 0.4 });
        if (!r) return;
        c.toBlob((b) => {
          if (!b) return;
          url = URL.createObjectURL(b);
          setSrc(url);
        }, "image/png");
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  }, [snapshot]);

  return (
    <Link href={`/gallery/${snapshot.reviewId}`} className="block rounded-xl border border-line bg-card p-1.5 transition hover:border-[#62866b] sm:p-2">
      <div ref={ref} className="aspect-square overflow-hidden rounded-md bg-[#e8e4da]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src && <img src={src} alt={`${snapshot.nickname}의 책장 썸네일`} className="h-full w-full object-cover" />}
      </div>
      <div className="flex items-center justify-between gap-1 px-0.5 pt-2">
        <strong className="truncate text-sm">{snapshot.nickname}</strong>
        {isDemo && (
          <span className="shrink-0 rounded bg-[#f0e9d9] px-1.5 py-0.5 text-[10px] font-bold text-[#6d5526]">
            {(snapshot as DemoPost).own ? "내 브라우저" : "예시"}
          </span>
        )}
      </div>
      <p className="px-0.5 text-[11px] text-muted">
        {snapshot.bookCount}권 등록 · {new Date(snapshot.publishedAt).toLocaleDateString("ko-KR")}
      </p>
    </Link>
  );
}
