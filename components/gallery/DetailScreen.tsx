"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { api, ApiError } from "@/lib/client/api";
import { DEMO_EXAMPLES, readDemoPosts } from "@/lib/client/demo-gallery";
import { snapshotToCard } from "@/lib/canvas/model";
import { CardCanvas } from "@/components/preview/CardCanvas";
import { ItemTextList } from "@/components/preview/ItemTextList";
import { Modal } from "@/components/ui/Modal";
import { THEMES } from "@/config/themes";
import type { PublicSnapshot } from "@/types";
import { withDemoCovers } from "./demo";

type State =
  | { kind: "loading" }
  | { kind: "notfound" }
  | { kind: "error"; message: string }
  | { kind: "ready"; snapshot: PublicSnapshot | null; isOwner: boolean; isPublic: boolean };

export function DetailScreen({ id }: { id: string }) {
  const app = useApp();
  const { config, hydrated, getToken, toast, authStatus } = app;
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!hydrated) return;
    let alive = true;
    (async () => {
      if (config.mode === "demo") {
        const p = [...readDemoPosts(), ...DEMO_EXAMPLES].find((x) => x.reviewId === id);
        setState(p ? { kind: "ready", snapshot: withDemoCovers(p), isOwner: p.own, isPublic: true } : { kind: "notfound" });
        return;
      }
      try {
        const token = await getToken();
        const r = await api<{ snapshot: PublicSnapshot | null; isOwner: boolean; isPublic: boolean }>(`/api/gallery/${encodeURIComponent(id)}`, { token });
        if (alive) setState({ kind: "ready", ...r });
      } catch (e) {
        if (!alive) return;
        if (e instanceof ApiError && e.status === 404) setState({ kind: "notfound" });
        else setState({ kind: "error", message: e instanceof ApiError ? e.message : "불러오지 못했어요." });
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, hydrated, config.mode, getToken, attempt, authStatus]);

  const unpublish = async () => {
    if (!confirm("공개를 해제할까요? 목록과 상세 페이지에서 바로 보이지 않게 돼요. 작성 내용은 유지돼요.")) return;
    setBusy(true);
    try {
      await app.unpublish(id);
      toast("공개를 해제했어요.");
      if (config.mode === "demo") router.push("/gallery");
      else setAttempt((a) => a + 1);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "공개 해제에 실패했어요.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await app.deleteReview(id);
      setConfirmDelete(false);
      toast("결산을 삭제했어요.");
      router.push("/gallery");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "삭제에 실패했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  if (state.kind === "loading") return <div className="panel mt-4 aspect-square max-w-xl animate-pulse" aria-label="불러오는 중" />;
  if (state.kind === "notfound")
    return (
      <div className="panel mt-6 py-10 text-center" data-testid="detail-notfound">
        <p className="mb-3 font-bold">공개되지 않았거나 존재하지 않는 책장이에요.</p>
        <Link href="/gallery" className="btn-secondary">
          공개 목록으로
        </Link>
      </div>
    );
  if (state.kind === "error")
    return (
      <div role="alert" className="panel mt-6 text-center text-sm">
        <p className="mb-3">{state.message}</p>
        <button className="btn-secondary" onClick={() => setAttempt((a) => a + 1)}>
          다시 시도
        </button>
      </div>
    );

  const s = state.snapshot;
  const ownerControls = state.isOwner && (
    <div className="flex flex-wrap gap-2 border-t border-line pt-3" data-testid="owner-controls">
      <Link href="/write" className="btn-secondary">
        수정하기
      </Link>
      {state.isPublic && (
        <button type="button" className="btn-secondary" onClick={unpublish} disabled={busy}>
          공개 해제
        </button>
      )}
      <button type="button" className="btn-danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
        삭제
      </button>
    </div>
  );

  return (
    <div>
      <Link href="/gallery" className="btn-ghost -ml-2 mb-2">
        ← 공개 목록으로
      </Link>
      {!s ? (
        <div className="panel space-y-3 text-sm">
          <p className="font-bold">비공개 상태인 내 결산이에요. 다른 사람에게는 보이지 않아요.</p>
          <Link href="/preview" className="btn-primary">
            미리보기에서 다시 공개하기
          </Link>
          {ownerControls}
        </div>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[1.2fr_1fr]">
          <section className="panel">
            <CardCanvas model={snapshotToCard(s)} label={`${s.nickname}의 ${s.year} 독서 결산 이미지`} testId="detail-canvas" />
          </section>
          <section className="panel">
            <h1 className="font-serif text-2xl font-bold [overflow-wrap:anywhere]">{s.nickname}의 책장</h1>
            <p className="text-xs text-muted">
              {s.bookCount}권 등록 · {THEMES[s.theme].name} 테마 · {new Date(s.publishedAt).toLocaleDateString("ko-KR")} 공개
            </p>
            <ItemTextList items={snapshotToCard(s).items} heading="질문별 도서" links={s.items.map((i) => i.link)} />
            {s.items.some((i) => i.source === "yes24") && <p className="note mt-2">도서 정보 출처: 예스24</p>}
            {s.items.some((i) => i.source === "nl") && <p className="note mt-2">도서 정보 출처: 국립중앙도서관</p>}
            {ownerControls}
            {!state.isOwner && (
              <Link href="/write" className="btn-primary mt-3 w-full">
                나의 독서 결산 만들기
              </Link>
            )}
          </section>
        </div>
      )}

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="결산을 영구 삭제할까요?">
        <p className="text-sm leading-relaxed">
          공개 책장과 서버에 저장된 결산·첨부 표지가 영구 삭제되며 되돌릴 수 없어요. 이미 다른 사람이 저장한 이미지는 회수할 수 없어요. 이 기기에서
          작성 중인 내용은 남아 있어요.
        </p>
        <div className="mt-4 flex gap-2">
          <button type="button" className="btn-secondary flex-1" onClick={() => setConfirmDelete(false)}>
            취소
          </button>
          <button type="button" className="btn-danger flex-1" onClick={remove} disabled={busy} data-testid="confirm-delete">
            영구 삭제
          </button>
        </div>
      </Modal>
    </div>
  );
}
