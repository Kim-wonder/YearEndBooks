"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * 접근성 모달: 네이티브 <dialog> showModal → 포커스 가둠·ESC 닫기,
 * 닫힐 때 열기 전 요소로 포커스 복귀 (SRD §5 공통)
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
  testId?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      returnTo.current = document.activeElement as HTMLElement | null;
      d.showModal();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onDialogClose = () => {
      returnTo.current?.focus?.();
      if (open) onClose();
    };
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    d.addEventListener("close", onDialogClose);
    d.addEventListener("cancel", onCancel);
    return () => {
      d.removeEventListener("close", onDialogClose);
      d.removeEventListener("cancel", onCancel);
    };
  }, [open, onClose]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid={testId}
      className={`m-auto max-h-[88dvh] overflow-y-auto rounded-2xl border border-line bg-card p-0 shadow-2xl`}
      style={{ width: `min(calc(100% - 20px), ${wide ? 560 : 480}px)` }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="p-4 sm:p-5">
          <div className="mb-3 flex items-start justify-between gap-3">
            <h2 id={titleId} className="pt-2 text-lg font-bold leading-snug">
              {title}
            </h2>
            <button type="button" className="btn-ghost -mr-2 shrink-0" onClick={onClose} aria-label="닫기">
              닫기
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
