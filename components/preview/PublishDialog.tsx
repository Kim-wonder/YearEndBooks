"use client";
import { useId, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { useApp } from "@/components/AppProvider";
import { THEMES } from "@/config/themes";
import { progressOf } from "@/lib/draft/model";
import { ApiError } from "@/lib/client/api";

type Props = { open: boolean; onClose: () => void; onDone: (reviewId: string) => void };

export function PublishDialog(props: Props) {
  return (
    <Modal open={props.open} onClose={props.onClose} title="갤러리에 공개하기" testId="publish-dialog">
      <PublishForm {...props} />
    </Modal>
  );
}

function PublishForm({ onClose, onDone }: Props) {
  const { draft, publish, config } = useApp();
  const [consent, setConsent] = useState(false); // 동의 기본값: 미선택 (열 때마다 새로 마운트)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const cid = useId();

  const submit = async (force = false) => {
    if (!consent) {
      setError({ code: "CONSENT_REQUIRED", message: "공개 동의를 선택해 주세요." });
      return;
    }
    if (busy) return; // 중복 클릭 방지 (서버도 멱등 처리)
    setBusy(true);
    setError(null);
    try {
      const r = await publish({ force });
      onDone(r.reviewId);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "INTERNAL_ERROR", "공개하지 못했어요.");
      setError({ code: err.code, message: `${err.message} 작성한 초안은 그대로 있어요.` });
      setBusy(false);
    }
  };

  const books = progressOf(draft.items).books;

  return (
    <>
      <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-white p-3 text-sm">
        <dt className="text-muted">닉네임</dt>
        <dd className="font-bold [overflow-wrap:anywhere]">{draft.nickname.trim()}</dd>
        <dt className="text-muted">등록 도서</dt>
        <dd>{books}권</dd>
        <dt className="text-muted">테마</dt>
        <dd>{THEMES[draft.theme].name}</dd>
      </dl>
      <p className="text-sm leading-relaxed">
        닉네임과 선택한 도서, 결산 이미지가 공개 갤러리에 표시되며 <strong>누구나 열람할 수 있습니다.</strong> 공개 해제 또는 삭제가 가능하지만
        이미 다른 사람이 저장한 이미지는 회수할 수 없습니다.
      </p>
      <p className="note mt-2">
        별도 회원가입 없이 이 브라우저의 익명 세션으로 소유자를 확인해요. 브라우저 데이터를 삭제하거나 다른 기기에서는 수정·삭제 권한이
        사라질 수 있고, 닉네임만으로는 복구할 수 없어요.
        {config.mode === "demo" && " (데모 모드: 이 브라우저에만 저장됩니다)"}
      </p>
      <label htmlFor={cid} className="mt-3 flex items-start gap-2 rounded-lg border border-line bg-white p-3 text-sm font-bold">
        <input id={cid} type="checkbox" className="mt-0.5 size-5" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="consent" />
        위 내용을 확인했으며 공개에 동의합니다.
      </label>
      {error && (
        <div role="alert" className="mt-3 text-sm font-bold text-danger" data-testid="publish-error">
          <p>{error.message}</p>
          {error.code === "REVISION_CONFLICT" && (
            <button type="button" className="btn-secondary mt-2" onClick={() => submit(true)} disabled={busy}>
              현재 화면 내용으로 저장 후 공개
            </button>
          )}
        </div>
      )}
      <div className="mt-4 flex gap-2">
        <button type="button" className="btn-secondary flex-1" onClick={onClose}>
          취소
        </button>
        <button type="button" className="btn-primary flex-1" onClick={() => submit(false)} disabled={busy || !consent} data-testid="publish">
          {busy ? "공개하는 중…" : "공개"}
        </button>
      </div>
    </>
  );
}
