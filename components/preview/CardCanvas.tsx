"use client";
import { useEffect, useRef, useState } from "react";
import { renderCard, type RenderResult } from "@/lib/canvas/render";
import type { CardModel } from "@/lib/canvas/model";

/** 결산 카드 캔버스 — 미리보기·다운로드와 동일한 renderCard 사용 */
export function CardCanvas({
  model,
  scale = 1,
  label,
  onRendered,
  canvasRef,
  testId,
}: {
  model: CardModel;
  scale?: number;
  label: string;
  onRendered?: (r: RenderResult) => void;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
  testId?: string;
}) {
  const own = useRef<HTMLCanvasElement>(null);
  const ref = canvasRef ?? own;
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify(model);
  const cb = useRef(onRendered);
  useEffect(() => {
    cb.current = onRendered;
  }, [onRendered]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let alive = true;
    renderCard(c, JSON.parse(key) as CardModel, { scale })
      .then((r) => {
        if (!alive || !r) return;
        setFailed(false);
        c.dataset.rendered = "1";
        cb.current?.(r);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [key, scale, ref, attempt]);

  return (
    <div className="relative">
      <canvas
        ref={ref}
        width={Math.round(1080 * scale)}
        height={Math.round(1080 * scale)}
        role="img"
        aria-label={label}
        data-testid={testId}
        className="block h-auto w-full rounded-md bg-[#e8e4da]"
      />
      {failed && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-md bg-white/90 text-sm">
          미리보기를 만들지 못했어요. 작성 내용은 그대로 있어요.
          <button type="button" className="btn-secondary" onClick={() => setAttempt((a) => a + 1)}>
            다시 시도
          </button>
        </div>
      )}
    </div>
  );
}
