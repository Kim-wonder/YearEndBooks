"use client";
import { useApp } from "@/components/AppProvider";

/** 임시저장 상태, 인증 실패, 다중 탭 충돌 안내 (F-001, F-007) */
export function StatusBanners() {
  const { saveStatus, authStatus, externalDraft, acceptExternal, keepMine, missingImages, config } = useApp();
  return (
    <div className="mb-3 space-y-2" aria-live="polite">
      <p className="text-right text-xs text-muted" data-testid="save-status">
        {saveStatus === "saving" && "저장 중…"}
        {saveStatus === "saved" && "이 브라우저에 임시저장 완료"}
        {saveStatus === "error" && !externalDraft && (
          <span className="font-bold text-danger">저장 실패 — 브라우저 저장 공간이 부족하거나 시크릿 모드일 수 있어요.</span>
        )}
      </p>
      {externalDraft && (
        <div role="alert" className="rounded-lg border border-gold bg-[#fbf3df] p-3 text-sm" data-testid="tab-conflict">
          <p className="mb-2 font-bold">다른 탭에서 수정된 최신 초안이 있어요.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={acceptExternal}>
              최신본 불러오기
            </button>
            <button type="button" className="btn-secondary" onClick={keepMine}>
              이 탭 내용으로 덮어쓰기
            </button>
          </div>
        </div>
      )}
      {config.mode === "supabase" && authStatus === "failed" && (
        <p role="alert" className="rounded-lg border border-danger/30 bg-white p-3 text-sm">
          익명 세션을 만들지 못했어요. 작성과 이미지 저장은 가능하지만 갤러리 공개는 할 수 없어요. 잠시 후 새로고침해 주세요.
        </p>
      )}
      {missingImages.length > 0 && (
        <p className="rounded-lg bg-white p-3 text-xs text-muted">일부 첨부 표지를 이 브라우저에서 찾을 수 없어 대체 표지로 표시돼요.</p>
      )}
    </div>
  );
}
