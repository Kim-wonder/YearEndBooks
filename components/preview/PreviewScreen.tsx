"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { useCardModel } from "@/components/useCardModel";
import { CardCanvas } from "./CardCanvas";
import { ThemePicker } from "./ThemePicker";
import { ItemTextList } from "./ItemTextList";
import { PublishDialog } from "./PublishDialog";
import { Modal } from "@/components/ui/Modal";
import { canvasToPng, renderCard } from "@/lib/canvas/render";
import { placeholderNoticeCategories } from "@/lib/canvas/model";
import { savePng } from "@/lib/client/download";
import { isDirtySincePublish, progressOf, setTheme, validateForExport } from "@/lib/draft/model";
import { safeFileName } from "@/lib/validation/nickname";
import { categoryLabel, type CategoryId } from "@/config/categories";
import { ApiError } from "@/lib/client/api";
import { StatusBanners } from "@/components/editor/StatusBanners";

export function PreviewScreen() {
  const app = useApp();
  const { draft, update, config, hydrated, toast, ensureAuth } = app;
  const model = useCardModel();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const [fallbacks, setFallbacks] = useState<CategoryId[]>([]);
  const [publishOpen, setPublishOpen] = useState(false);
  const [unpubBusy, setUnpubBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    ensureAuth();
  }, [ensureAuth]);

  const prog = progressOf(draft.items);
  const validity = validateForExport(draft);
  const policyNotice = placeholderNoticeCategories(draft, config.coverPolicy);
  const isPublished = !!draft.publishedAt && draft.publishedLocalRevision !== null;
  const dirty = isPublished && isDirtySincePublish(draft);

  const validityText =
    !validity.ok && validity.reason === "nickname"
      ? "이미지 저장과 공개에는 닉네임이 필요해요."
      : !validity.ok && validity.reason === "books"
        ? "이미지 저장과 공개에는 책이 한 권 이상 필요해요."
        : null;

  const download = async () => {
    if (busyRef.current) return; // 반복 클릭 방지
    if (!validity.ok) {
      setSaveMsg({ ok: false, text: validityText! });
      return;
    }
    busyRef.current = true;
    setSaving(true);
    setSaveMsg(null);
    try {
      // 미리보기와 동일한 렌더 함수·동일 데이터로 1080×1080 PNG 생성
      const c = document.createElement("canvas");
      const r = await renderCard(c, model, { scale: 1 });
      if (!r) throw new Error("render cancelled");
      const blob = await canvasToPng(c);
      const outcome = await savePng(blob, safeFileName(draft.nickname, draft.year));
      if (outcome.kind === "download-started")
        setSaveMsg({ ok: true, text: "이미지(PNG) 다운로드를 시작했어요. 브라우저의 다운로드 목록을 확인해 주세요." });
      else if (outcome.kind === "shared") setSaveMsg({ ok: true, text: "공유 메뉴를 열었어요. '이미지 저장'을 선택하면 사진에 저장돼요." });
      else if (outcome.kind === "manual") setManualUrl(outcome.url);
      else setSaveMsg({ ok: false, text: "저장을 취소했어요." });
    } catch {
      setSaveMsg({ ok: false, text: "이미지를 만들지 못했어요. 작성 내용은 그대로 있으니 다시 시도해 주세요." });
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  const unpublish = async () => {
    if (!draft.reviewId || !confirm("공개를 해제할까요? 갤러리와 상세 페이지에서 바로 보이지 않게 돼요. 작성 내용은 유지돼요.")) return;
    setUnpubBusy(true);
    try {
      await app.unpublish(draft.reviewId);
      toast("공개를 해제했어요.");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "공개 해제에 실패했어요.");
    } finally {
      setUnpubBusy(false);
    }
  };

  return (
    <div>
      <section className="py-3 text-center sm:py-5">
        <h1 className="font-serif text-2xl font-bold sm:text-3xl">미리보기 및 저장</h1>
        <p className="mt-1 text-sm text-muted">테마를 고르고 정사각형 이미지를 저장하거나 갤러리에 공개해 보세요.</p>
      </section>
      <StatusBanners />
      <div className="grid items-start gap-5 lg:grid-cols-[1.15fr_1fr]">
        <section className="panel">
          <div className="mb-3">
            <ThemePicker value={draft.theme} onChange={(t) => update((d) => setTheme(d, t))} />
          </div>
          {hydrated && (
            <CardCanvas
              model={model}
              scale={1}
              label={`${draft.nickname || "나"}의 ${draft.year} 독서 결산 이미지`}
              testId="final-canvas"
              onRendered={(r) => setFallbacks(r.fallbackCategories)}
            />
          )}
          <ItemTextList items={model.items} />
        </section>

        <section className="panel space-y-4">

          <ul className="space-y-1 text-xs text-muted" data-testid="preview-notices">
            {prog.handled < 9 && <li>· 아직 {9 - prog.handled}칸이 비어 있어요. 빈 칸은 이미지에 빈 칸으로 표시돼요.</li>}
            {policyNotice.length > 0 && (
              <li>· 표지 이미지 합성 권한이 확인되지 않아, 결산 이미지와 공개 카드에는 제목으로 만든 대체 표지가 사용돼요.</li>
            )}
            {fallbacks.length > 0 && <li>· 표지를 불러오지 못한 칸({fallbacks.map(categoryLabel).join(", ")})은 대체 표지로 표시돼요.</li>}
          </ul>

          <div>
            <h2 className="mb-2 text-base font-bold">개인 소장</h2>
            <button type="button" className="btn-primary w-full" onClick={download} disabled={saving} data-testid="download">
              {saving ? "이미지 만드는 중…" : "이미지 저장"}
            </button>
            {(saveMsg || (!validity.ok && validityText)) && (
              <p role="status" className={`mt-2 text-sm ${saveMsg?.ok ? "text-primary" : "text-danger"}`} data-testid="save-msg">
                {saveMsg?.text ?? validityText}
              </p>
            )}
            <p className="note mt-1">이미지 저장만으로는 다른 사람에게 공개되지 않아요.</p>
          </div>

          <div className="border-t border-line pt-4">
            <h2 className="mb-2 text-base font-bold">친구들과 나누기</h2>
            {isPublished && (
              <div className="mb-2 rounded-lg bg-soft p-3 text-sm" data-testid="publish-status">
                <p>
                  <strong>공개 중</strong> · {new Date(draft.publishedAt!).toLocaleString("ko-KR")}
                </p>
                {dirty && <p className="mt-1 text-xs">공개 이후 바뀐 내용이 있어요. 다시 공개해야 갤러리에 반영돼요.</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link href={`/gallery/${draft.reviewId}`} className="btn-secondary">
                    내 공개 책장 보기
                  </Link>
                  <button type="button" className="btn-danger" onClick={unpublish} disabled={unpubBusy}>
                    공개 해제
                  </button>
                </div>
              </div>
            )}
            <button
              type="button"
              className="btn-primary w-full"
              data-testid="open-publish"
              onClick={() => {
                if (!validity.ok) {
                  setSaveMsg({ ok: false, text: validityText! });
                  return;
                }
                setPublishOpen(true);
              }}
            >
              {isPublished ? (dirty ? "변경사항 다시 공개하기" : "공개 내용 다시 저장하기") : "갤러리에 공개하기"}
            </button>
            {config.mode === "demo" && <p className="note mt-1">데모 모드: 이 브라우저의 갤러리에만 저장되고 다른 기기와 공유되지 않아요.</p>}
          </div>
          <Link href="/write" className="btn-secondary w-full">
            수정하기
          </Link>
        </section>
      </div>

      <PublishDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        onDone={(id) => {
          setPublishOpen(false);
          toast("갤러리에 공개했어요.");
          router.push(`/gallery/${id}`);
        }}
      />

      <Modal open={!!manualUrl} onClose={() => setManualUrl(null)} title="이미지를 길게 눌러 저장하세요">
        {manualUrl && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={manualUrl} alt="저장할 결산 이미지" className="w-full rounded" />
            <p className="note mt-2">이미지를 길게 누른 뒤 ‘사진에 저장’ 또는 ‘이미지 저장’을 선택해 주세요.</p>
          </>
        )}
      </Modal>
    </div>
  );
}
