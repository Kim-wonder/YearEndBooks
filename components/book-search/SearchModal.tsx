"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { CoverThumb } from "@/components/ui/CoverThumb";
import { api, ApiError } from "@/lib/client/api";
import { useApp } from "@/components/AppProvider";
import type { DraftItem, StandardBook } from "@/types";

interface SearchResponse {
  items: StandardBook[];
  page: number;
  hasNext: boolean;
  total: number | null;
  provider: { id: string; label: string | null; attribution: { label: string; homepage: string } | null };
}

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "done"; items: StandardBook[]; page: number; hasNext: boolean; loadingMore?: boolean }
  | { kind: "empty" }
  | { kind: "error"; code: string; message: string };

const TYPES = [
  { v: "auto", l: "자동" },
  { v: "title", l: "제목" },
  { v: "author", l: "저자" },
  { v: "isbn", l: "ISBN" },
] as const;

type Props = {
  open: boolean;
  label: string;
  item: DraftItem | null;
  onClose: () => void;
  onPick: (b: StandardBook) => void;
  onManual: () => void;
  onSkip: () => void;
  onClear: () => void;
};

export function SearchModal(props: Props) {
  return (
    <Modal open={props.open} onClose={props.onClose} title={props.label} wide testId="search-modal">
      <SearchPanel {...props} />
    </Modal>
  );
}

/** 모달이 열릴 때마다 새로 마운트 → 검색 상태 초기화, 닫히면 진행 중 요청 취소 (기존 칸 유지) */
function SearchPanel({ item, onPick, onManual, onSkip, onClear }: Props) {
  const { config } = useApp();
  const [q, setQ] = useState("");
  const [type, setType] = useState<(typeof TYPES)[number]["v"]>("auto");
  const [state, setState] = useState<State>({ kind: "idle" });
  const [attribution, setAttribution] = useState<SearchResponse["provider"]["attribution"]>(null);
  const reqId = useRef(0);
  const ctrl = useRef<AbortController | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const notConfigured = config.bookProvider === "none";

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      clearTimeout(t);
      ctrl.current?.abort();
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, []);

  const run = useCallback(
    async (query: string, t: string, page = 1) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      const id = ++reqId.current; // 오래된 응답이 최신 결과를 덮지 않도록 요청 식별자 확인
      setState((s) => (page > 1 && s.kind === "done" ? { ...s, loadingMore: true } : { kind: "loading" }));
      try {
        const r = await api<SearchResponse>(`/api/books/search?q=${encodeURIComponent(trimmed)}&type=${t}&page=${page}`, { signal: c.signal });
        if (id !== reqId.current) return;
        setAttribution(r.provider.attribution);
        setState((s) => {
          const prev = page > 1 && s.kind === "done" ? s.items : [];
          const items = [...prev, ...r.items];
          if (!items.length) return { kind: "empty" };
          return { kind: "done", items, page: r.page, hasNext: r.hasNext };
        });
      } catch (e) {
        if ((e as DOMException)?.name === "AbortError" || id !== reqId.current) return;
        const err = e instanceof ApiError ? e : new ApiError(0, "NETWORK_ERROR", "검색 중 오류가 발생했어요.");
        setState({ kind: "error", code: err.code, message: err.message });
      }
    },
    [],
  );

  // 2자 이상 입력 시 350ms 디바운스 자동 검색, 1자는 검색 버튼/Enter 로만
  const onInput = (v: string) => {
    setQ(v);
    if (debounce.current) clearTimeout(debounce.current);
    if (notConfigured) return;
    if (v.trim().length >= 2) debounce.current = setTimeout(() => run(v, type), 350);
  };

  const hasBook = item && item.status !== "empty";

  return (
    <>
      {hasBook && (
        <div className="mb-3 rounded-lg bg-soft px-3 py-2 text-sm">
          현재:{" "}
          <strong>
            {item.status === "selected" ? item.book.title : item.status === "manual" ? item.title : "해당 없음"}
          </strong>
        </div>
      )}
      {notConfigured ? (
        <p className="mb-3 rounded-lg border border-[#ead9b0] bg-[#fbf1d9] p-3 text-sm" role="alert">
          도서 검색이 아직 연동되지 않았어요. 아래의 <strong>직접 등록</strong>으로 책을 추가해 주세요.
        </p>
      ) : (
        <form
          role="search"
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (debounce.current) clearTimeout(debounce.current);
            run(q, type);
          }}
        >
          <label className="sr-only" htmlFor="book-search-type">
            검색 기준
          </label>
          <select
            id="book-search-type"
            value={type}
            onChange={(e) => {
              setType(e.target.value as typeof type);
              if (q.trim()) run(q, e.target.value);
            }}
            className="input w-auto! shrink-0 pr-2"
          >
            {TYPES.map((t) => (
              <option key={t.v} value={t.v}>
                {t.l}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="book-search-q">
            도서명 또는 저자 검색
          </label>
          <input
            ref={inputRef}
            id="book-search-q"
            className="input flex-1 basis-40"
            placeholder="도서명 또는 저자 검색"
            value={q}
            maxLength={100}
            enterKeyHint="search"
            onChange={(e) => onInput(e.target.value)}
          />
          <button type="submit" className="btn-primary shrink-0" disabled={!q.trim()}>
            검색
          </button>
        </form>
      )}

      <div className="mt-3 min-h-24" aria-live="polite" aria-busy={state.kind === "loading"}>
        {state.kind === "idle" && !notConfigured && (
          <p className="note">제목·저자·ISBN으로 검색하세요. 한 글자 제목은 검색 버튼을 눌러 주세요.</p>
        )}
        {state.kind === "loading" && (
          <ul aria-label="검색 중" className="space-y-2">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex animate-pulse items-center gap-3 py-1">
                <span className="h-[76px] w-[54px] rounded bg-[#e6e3d8]" />
                <span className="h-4 flex-1 rounded bg-[#e6e3d8]" />
              </li>
            ))}
          </ul>
        )}
        {state.kind === "empty" && (
          <div className="rounded-lg bg-white p-4 text-center text-sm" data-testid="search-empty">
            <p className="mb-2">검색 결과가 없어요.</p>
            <button type="button" className="btn-secondary" onClick={onManual}>
              직접 등록하기
            </button>
          </div>
        )}
        {state.kind === "error" && (
          <div className="rounded-lg border border-danger/30 bg-white p-4 text-center text-sm" role="alert" data-testid="search-error">
            <p className="mb-2">{state.message}</p>
            <div className="flex justify-center gap-2">
              {state.code !== "PROVIDER_NOT_CONFIGURED" && state.code !== "VALIDATION_ERROR" && (
                <button type="button" className="btn-secondary" onClick={() => run(q, type)}>
                  다시 시도
                </button>
              )}
              <button type="button" className="btn-secondary" onClick={onManual}>
                직접 등록하기
              </button>
            </div>
          </div>
        )}
        {state.kind === "done" && (
          <>
            <ul className="divide-y divide-line" data-testid="search-results">
              {state.items.map((b, i) => (
                <li key={`${b.source}-${b.sourceBookId ?? i}-${i}`} className="flex items-center gap-3 py-2.5">
                  <CoverThumb src={b.coverPolicy !== "none" ? b.coverUrl : null} title={b.title} author={b.author} />
                  <div className="min-w-0 flex-1">
                    <strong className="block text-sm leading-snug [overflow-wrap:anywhere]">{b.title}</strong>
                    <span className="block text-xs text-muted [overflow-wrap:anywhere]">
                      {[b.author, b.publisher, b.publishDate].filter(Boolean).join(" · ") || "저자 정보 없음"}
                    </span>
                    {(b.isbn || b.link) && (
                      <span className="block text-[11px] text-muted">
                        {b.isbn && <>ISBN {b.isbn}</>}
                        {b.link && (
                          <>
                            {b.isbn && " · "}
                            <a href={b.link} target="_blank" rel="noopener noreferrer" className="underline">
                              {config.bookProviderLabel}에서 보기
                            </a>
                          </>
                        )}
                      </span>
                    )}
                    {b.source === "demo" && <span className="text-[10px] font-bold text-gold-dark">데모 샘플</span>}
                  </div>
                  <button type="button" className="btn-primary shrink-0 px-3" onClick={() => onPick(b)} aria-label={`${b.title} 선택`}>
                    선택
                  </button>
                </li>
              ))}
            </ul>
            {state.hasNext && (
              <button type="button" className="btn-secondary mt-2 w-full" disabled={state.loadingMore} onClick={() => run(q, type, state.page + 1)}>
                {state.loadingMore ? "불러오는 중…" : "결과 더 보기"}
              </button>
            )}
            {attribution && (
              <p className="note mt-2">
                <a href={attribution.homepage} target="_blank" rel="noopener noreferrer" className="underline">
                  {attribution.label}
                </a>
              </p>
            )}
          </>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-3">
        <button type="button" className="btn-secondary" onClick={onManual}>
          직접 등록
        </button>
        <button type="button" className="btn-secondary" onClick={onSkip}>
          해당 없음
        </button>
        {hasBook && (
          <button type="button" className="btn-danger col-span-2 sm:col-span-1" onClick={onClear}>
            선택 삭제
          </button>
        )}
      </div>
    </>
  );
}
