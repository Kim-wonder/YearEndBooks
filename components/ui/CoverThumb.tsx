"use client";
import { useState } from "react";

function hashColor(s: string): string {
  const palette = ["#5b6f8f", "#7a5c4f", "#4f7a6a", "#8a6b3f", "#6a5a85", "#3f6f7a", "#8a4f5c", "#5f6b45"];
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

/** 표지 썸네일: 표시 허용된 이미지가 있으면 원본 비율로, 없거나 실패하면 자체 대체 표지 */
export function CoverThumb({
  src,
  title,
  author,
  size = "md",
}: {
  src: string | null;
  title: string;
  author?: string | null;
  size?: "sm" | "md";
}) {
  const [failed, setFailed] = useState(false);
  const box = size === "sm" ? "h-[66px] w-[46px]" : "h-[76px] w-[54px]";
  if (src && !failed) {
    return (
      <span className={`flex ${box} shrink-0 items-center justify-center`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="max-h-full max-w-full rounded-[2px] object-contain shadow-[2px_3px_4px_rgba(0,0,0,.18)]"
        />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={`flex ${box} shrink-0 items-center justify-center overflow-hidden rounded-[2px] border-l-[3px] border-black/15 p-1 text-center text-[9px] font-bold leading-tight text-white shadow-[2px_3px_4px_rgba(0,0,0,.18)] [word-break:keep-all]`}
      style={{ background: hashColor(`${title}${author ?? ""}`) }}
    >
      <span className="line-clamp-4">{title}</span>
    </span>
  );
}
