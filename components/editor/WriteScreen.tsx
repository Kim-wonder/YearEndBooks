"use client";
import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { CATEGORIES } from "@/config/categories";
import { LIMITS, SITE } from "@/config/site";
import { SlotCard } from "./SlotCard";
import { SearchModal } from "@/components/book-search/SearchModal";
import { ManualModal, type ManualResult } from "@/components/book-search/ManualModal";
import { CardCanvas } from "@/components/preview/CardCanvas";
import { useCardModel } from "@/components/useCardModel";
import { ThemePicker } from "@/components/preview/ThemePicker";
import { clearItem, manualItem, progressOf, selectBook, setItem, setNickname, setTheme, skipItem } from "@/lib/draft/model";
import { graphemeLength, normalizeNickname, nicknameMessage } from "@/lib/validation/nickname";
import { DEMO_BOOKS } from "@/lib/books/demo";
import type { DraftItem, SelectedBook, StandardBook } from "@/types";
import { ApiError } from "@/lib/client/api";
import { StatusBanners } from "./StatusBanners";

export function WriteScreen() {
  const app = useApp();
  const { draft, update, config, hydrated, ensureAuth, toast, addLocalImage, releaseLocalImage, localImages } = app;
  const model = useCardModel();
  const [open, setOpen] = useState<{ kind: "search" | "manual"; index: number } | null>(null);
  const nickId = useId();
  const prog = progressOf(draft.items);
  const nickCheck = normalizeNickname(draft.nickname);
  const [nickTouched, setNickTouched] = useState(false);

  useEffect(() => {
    ensureAuth(); // 작성 시작 시 익명 세션 생성·복구 (F-001)
  }, [ensureAuth]);

  const current: DraftItem | null = open ? draft.items[open.index] : null;
  const label = open ? CATEGORIES[open.index].label : "";

  const replaceItem = useCallback(
    (index: number, fn: (d: typeof draft) => typeof draft) => {
      const prev = draft.items[index];
      const next = fn(draft);
      update(() => next);
      // 다른 칸이 참조하지 않는 이전 첨부 이미지만 정리
      if (prev.status === "manual" && prev.localImageId) releaseLocalImage(prev.localImageId, next.items);
    },
    [draft, update, releaseLocalImage],
  );

  const onPick = async (b: StandardBook) => {
    if (!open) return;
    const index = open.index;
    const book: SelectedBook = { ...b, bookId: null };
    replaceItem(index, (d) => selectBook(d, index, book));
    setOpen(null);
    if (config.mode === "supabase" && b.source !== "demo") {
      try {
        const bookId = await app.selectBookOnServer(b);
        if (bookId)
          update((d) => {
            const it = d.items[index];
            if (it.status !== "selected" || it.book.token !== b.token) return d;
            return { ...d, items: d.items.map((x, i) => (i === index ? { ...it, book: { ...it.book, bookId } } : x)) };
          });
      } catch (e) {
        // 등록 실패해도 초안에는 유지하고 공개 시 다시 시도
        if (e instanceof ApiError && e.status === 400) toast(e.message);
      }
    }
  };

  const onManualSave = async (r: ManualResult) => {
    if (!open) return;
    const index = open.index;
    const prev = draft.items[index];
    let localImageId: string | null = null;
    if (r.image === "keep" && prev.status === "manual") localImageId = prev.localImageId;
    else if (r.image instanceof Blob) {
      try {
        localImageId = await addLocalImage(r.image);
      } catch {
        toast("이 브라우저에서는 표지를 저장할 수 없어요(저장 공간 또는 시크릿 모드 제한). 표지 없이 등록할게요.");
      }
    }
    replaceItem(index, (d) => manualItem(d, index, { title: r.title, author: r.author, localImageId }));
    setOpen(null);
  };

  const fillSample = () => {
    if (prog.handled > 0 && !confirm("현재 작성한 내용을 샘플로 바꿀까요?")) return;
    update((d) => {
      let n = d;
      const picks = [0, 1, 2, 3, 4, -1, 5, 6, 7];
      picks.forEach((p, i) => {
        if (p < 0) n = skipItem(n, i);
        else {
          const [title, author] = DEMO_BOOKS[p];
          n = setItem(n, i, {
            status: "selected",
            book: { bookId: null, source: "demo", sourceBookId: `demo-${p + 1}`, isbn: null, title, author, publisher: null, publishDate: null, coverUrl: null, link: null, coverPolicy: "none", token: "" },
          });
        }
      });
      return n;
    });
  };

  return (
    <div>
      <section className="py-3 text-center sm:py-5">
        <p className="text-[11px] font-extrabold tracking-[3px] text-gold-dark">
          {SITE.englishName} · {SITE.year}
        </p>
        <h1 className="mt-1 font-serif text-2xl font-bold tracking-tight sm:text-3xl">나의 {SITE.year} 독서 결산</h1>
        <p className="mt-1 text-sm text-muted">아홉 가지 질문에 올해의 책을 골라 보세요.</p>
      </section>

      <StatusBanners />

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="panel" aria-label="결산 작성">
          <label htmlFor={nickId} className="mb-1.5 flex items-baseline justify-between text-sm font-bold">
            닉네임
            <span className="text-xs font-normal text-muted">
              {graphemeLength(draft.nickname.trim())}/{LIMITS.nicknameMax}
            </span>
          </label>
          <input
            id={nickId}
            className="input"
            placeholder="책장에 남길 이름"
            value={draft.nickname}
            maxLength={40}
            autoComplete="nickname"
            onBlur={() => setNickTouched(true)}
            onChange={(e) => update((d) => setNickname(d, e.target.value))}
            aria-invalid={!nickCheck.ok && nickTouched}
            aria-describedby={`${nickId}-msg`}
            data-testid="nickname"
          />
          <p id={`${nickId}-msg`} className={`mt-1 min-h-4 text-xs ${!nickCheck.ok && nickTouched ? "font-bold text-danger" : "text-muted"}`}>
            {!nickCheck.ok && nickTouched ? nicknameMessage(nickCheck.code) : "닉네임은 공개 시 갤러리에 표시돼요. 중복 가능."}
          </p>

          <div className="mt-3 flex items-center justify-between text-sm">
            <strong>나의 아홉 권</strong>
            <span className="text-xs text-muted" data-testid="progress-text">
              {prog.handled} / 9 처리 · 등록 도서 {prog.books}권
            </span>
          </div>
          <div
            className="my-2 h-1.5 overflow-hidden rounded bg-[#e5e8df]"
            role="progressbar"
            aria-label="작성 진행률"
            aria-valuemin={0}
            aria-valuemax={9}
            aria-valuenow={prog.handled}
          >
            <i className="block h-full bg-[#5e7f66] transition-all" style={{ width: `${prog.percent}%` }} />
          </div>

          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5" data-testid="slots">
            {draft.items.map((it, i) => (
              <SlotCard
                key={i}
                index={i}
                label={CATEGORIES[i].label}
                item={it}
                coverSrc={
                  it.status === "selected"
                    ? it.book.coverPolicy !== "none"
                      ? it.book.coverUrl
                      : null
                    : it.status === "manual" && it.localImageId
                      ? (localImages[it.localImageId] ?? null)
                      : null
                }
                onOpen={() => setOpen({ kind: "search", index: i })}
              />
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/preview" className="btn-primary flex-1">
              미리보기
            </Link>
            {config.mode === "demo" && (
              <>
                <button type="button" className="btn-secondary" onClick={fillSample}>
                  샘플 채우기
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    if (confirm("이 브라우저의 작성 내용을 모두 지울까요? (공개 게시물에는 영향 없음)")) app.resetDraft();
                  }}
                >
                  초기화
                </button>
              </>
            )}
          </div>
          <p className="note mt-2">모든 칸을 채우지 않아도 미리보기·이미지 저장이 가능해요. 저장·공개에는 닉네임과 책 1권 이상이 필요해요.</p>
        </section>

        <section className="panel" aria-label="실시간 미리보기">
          <h2 className="text-lg font-bold">실시간 미리보기</h2>
          <p className="note mb-2">책을 선택하면 바로 반영돼요.</p>
          {hydrated && <CardCanvas model={model} scale={0.5} label="결산 이미지 실시간 미리보기" testId="live-canvas" />}
          <div className="mt-3">
            <ThemePicker value={draft.theme} onChange={(t) => update((d) => setTheme(d, t))} />
          </div>
        </section>
      </div>

      <SearchModal
        open={open?.kind === "search"}
        label={label}
        item={current}
        onClose={() => setOpen(null)}
        onPick={onPick}
        onManual={() => open && setOpen({ kind: "manual", index: open.index })}
        onSkip={() => {
          if (!open) return;
          const i = open.index;
          replaceItem(i, (d) => skipItem(d, i));
          setOpen(null);
        }}
        onClear={() => {
          if (!open) return;
          const i = open.index;
          replaceItem(i, (d) => clearItem(d, i));
          setOpen(null);
        }}
      />
      <ManualModal open={open?.kind === "manual"} label={label} item={current} onClose={() => setOpen(null)} onSave={onManualSave} />
    </div>
  );
}
