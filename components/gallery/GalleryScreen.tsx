"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { api, ApiError } from "@/lib/client/api";
import { DEMO_EXAMPLES, readDemoPosts, type DemoPost } from "@/lib/client/demo-gallery";
import type { PublicSnapshot } from "@/types";
import { GalleryCard } from "./GalleryCard";
import { LIMITS } from "@/config/site";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; items: (PublicSnapshot | DemoPost)[]; nextCursor: string | null; loadingMore?: boolean; moreError?: string };

export function GalleryScreen() {
  const { config, hydrated } = useApp();
  const [state, setState] = useState<State>({ kind: "loading" });
  const loading = useRef(false);

  /** 데이터만 가져오는 순수 비동기 함수 (상태 변경은 호출 측에서 비동기로) */
  const fetchPage = useCallback(
    async (cursor: string | null): Promise<{ items: (PublicSnapshot | DemoPost)[]; nextCursor: string | null }> => {
      if (config.mode === "demo") return { items: [...readDemoPosts(), ...DEMO_EXAMPLES], nextCursor: null };
      return api<{ items: PublicSnapshot[]; nextCursor: string | null }>(
        `/api/gallery?year=${config.year}&limit=${LIMITS.galleryPageSize}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
    },
    [config.mode, config.year],
  );

  const load = useCallback(
    async (cursor: string | null) => {
      if (loading.current) return;
      loading.current = true;
      try {
        const r = await fetchPage(cursor);
        setState((s) => {
          const prev = cursor && s.kind === "ready" ? s.items : [];
          const seen = new Set(prev.map((p) => p.reviewId));
          return { kind: "ready", items: [...prev, ...r.items.filter((p) => !seen.has(p.reviewId))], nextCursor: r.nextCursor };
        });
      } catch (e) {
        const msg = e instanceof ApiError ? e.message : "목록을 불러오지 못했어요.";
        setState((s) => (cursor && s.kind === "ready" ? { ...s, loadingMore: false, moreError: msg } : { kind: "error", message: msg }));
      } finally {
        loading.current = false;
      }
    },
    [fetchPage],
  );

  useEffect(() => {
    if (!hydrated) return;
    let alive = true;
    fetchPage(null)
      .then((r) => alive && setState({ kind: "ready", items: r.items, nextCursor: r.nextCursor }))
      .catch((e) => alive && setState({ kind: "error", message: e instanceof ApiError ? e.message : "목록을 불러오지 못했어요." }));
    return () => {
      alive = false;
    };
  }, [hydrated, fetchPage]);

  const retry = () => {
    setState({ kind: "loading" });
    load(null);
  };
  const more = (cursor: string) => {
    setState((s) => (s.kind === "ready" ? { ...s, loadingMore: true, moreError: undefined } : s));
    load(cursor);
  };

  return (
    <div>
      <section className="flex flex-wrap items-end justify-between gap-3 py-3 sm:py-5">
        <div>
          <h1 className="font-serif text-2xl font-bold sm:text-3xl">우리들의 책장</h1>
          <p className="mt-1 text-sm text-muted">같은 한 해, 서로 다른 책 이야기.</p>
        </div>
        <Link href="/write" className="btn-primary">
          나의 독서 결산 만들기
        </Link>
      </section>

      {state.kind === "loading" && (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4" aria-label="불러오는 중">
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i} className="aspect-square animate-pulse rounded-xl bg-[#e6e3d8]" />
          ))}
        </ul>
      )}
      {state.kind === "error" && (
        <div role="alert" className="panel text-center text-sm">
          <p className="mb-3">{state.message}</p>
          <button type="button" className="btn-secondary" onClick={retry}>
            다시 시도
          </button>
        </div>
      )}
      {state.kind === "ready" && state.items.length === 0 && (
        <div className="panel py-10 text-center" data-testid="gallery-empty">
          <p className="mb-3 font-bold">아직 공개된 책장이 없어요</p>
          <Link href="/write" className="btn-primary">
            첫 번째 책장 만들기
          </Link>
        </div>
      )}
      {state.kind === "ready" && state.items.length > 0 && (
        <>
          <ul className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-4" data-testid="gallery-list">
            {state.items.map((p) => (
              <li key={p.reviewId}>
                <GalleryCard snapshot={p} />
              </li>
            ))}
          </ul>
          {state.nextCursor && (
            <button type="button" className="btn-secondary mx-auto mt-4 flex" disabled={state.loadingMore} onClick={() => more(state.nextCursor!)}>
              {state.loadingMore ? "불러오는 중…" : "더 보기"}
            </button>
          )}
          {state.moreError && (
            <p role="alert" className="mt-2 text-center text-sm text-danger">
              {state.moreError}
            </p>
          )}
        </>
      )}
    </div>
  );
}
