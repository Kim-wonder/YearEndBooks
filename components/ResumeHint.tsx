"use client";
import { useApp } from "./AppProvider";
import { progressOf } from "@/lib/draft/model";

export function ResumeHint() {
  const { draft, hydrated } = useApp();
  if (!hydrated) return null;
  const p = progressOf(draft.items);
  if (p.handled === 0 && !draft.nickname) return null;
  return <p className="text-xs text-muted">작성 중인 결산이 있어요 ({p.handled}/9). 이어서 작성할 수 있어요.</p>;
}
