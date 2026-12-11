"use client";
import { useId, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { prepareCoverImage } from "@/lib/client/image";
import { LIMITS } from "@/config/site";
import type { DraftItem } from "@/types";
import { useApp } from "@/components/AppProvider";

export interface ManualResult {
  title: string;
  author: string | null;
  /** 새 이미지 Blob, 기존 이미지 유지면 'keep', 제거면 null */
  image: Blob | "keep" | null;
}

type Props = {
  open: boolean;
  label: string;
  item: DraftItem | null;
  onClose: () => void;
  onSave: (r: ManualResult) => Promise<void>;
};

export function ManualModal(props: Props) {
  return (
    <Modal open={props.open} onClose={props.onClose} title={`직접 등록 · ${props.label}`} testId="manual-modal">
      <ManualForm {...props} />
    </Modal>
  );
}

/** 모달이 열릴 때마다 새로 마운트되어 기존 값으로 초기화된다. 취소 시 원래 칸은 변경되지 않는다. */
function ManualForm({ item, onClose, onSave }: Props) {
  const { localImages } = useApp();
  const m = item?.status === "manual" ? item : null;
  const keep = m?.localImageId && localImages[m.localImageId] ? m.localImageId : null;
  const [title, setTitle] = useState(m?.title ?? (item?.status === "selected" ? item.book.title : ""));
  const [author, setAuthor] = useState(m?.author ?? (item?.status === "selected" ? (item.book.author ?? "") : ""));
  const [image, setImage] = useState<Blob | "keep" | null>(keep ? "keep" : null);
  const [preview, setPreview] = useState<string | null>(keep ? localImages[keep] : null);
  const [rights, setRights] = useState(!!keep);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const ids = { title: useId(), author: useId(), file: useId(), rights: useId() };

  const onFile = async (f: File | undefined) => {
    setError(null);
    if (!f) return;
    const r = await prepareCoverImage(f);
    if (fileRef.current) fileRef.current.value = "";
    if (!r.ok) {
      setError(r.message); // 거절 시 기존 선택 유지
      return;
    }
    if (preview && image instanceof Blob) URL.revokeObjectURL(preview);
    setImage(r.blob);
    setPreview(URL.createObjectURL(r.blob));
    setRights(false);
  };

  const removeImage = () => {
    if (preview && image instanceof Blob) URL.revokeObjectURL(preview);
    setImage(null);
    setPreview(null);
    setRights(false);
  };

  const save = async () => {
    const t = title.normalize("NFC").trim();
    if (!t) return setError("책 제목을 입력해 주세요.");
    if (image instanceof Blob && !rights) return setError("이용 권한이 있는 이미지인지 확인해 주세요.");
    setBusy(true);
    try {
      await onSave({ title: t, author: author.normalize("NFC").trim() || null, image });
    } catch {
      setError("저장하지 못했어요. 입력 내용은 그대로 있으니 다시 시도해 주세요.");
      setBusy(false);
    }
  };

  return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="space-y-3"
      >
        <div>
          <label htmlFor={ids.title} className="mb-1 block text-sm font-bold">
            책 제목 <span className="text-danger">*</span>
          </label>
          <input id={ids.title} className="input" value={title} maxLength={LIMITS.manualTitleMax} onChange={(e) => setTitle(e.target.value)} aria-required="true" />
        </div>
        <div>
          <label htmlFor={ids.author} className="mb-1 block text-sm font-bold">
            저자 <span className="font-normal text-muted">(선택)</span>
          </label>
          <input id={ids.author} className="input" value={author} maxLength={LIMITS.manualAuthorMax} onChange={(e) => setAuthor(e.target.value)} />
        </div>
        <div>
          <label htmlFor={ids.file} className="mb-1 block text-sm font-bold">
            표지 이미지 <span className="font-normal text-muted">(선택 · JPEG/PNG/WebP · 5MB 이하)</span>
          </label>
          {preview ? (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="첨부한 표지 미리보기" className="h-28 max-w-24 rounded object-contain shadow" />
              <button type="button" className="btn-secondary" onClick={removeImage}>
                표지 제거
              </button>
            </div>
          ) : (
            <input
              ref={fileRef}
              id={ids.file}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-[#e8e8df] file:px-4 file:font-bold"
              onChange={(e) => onFile(e.target.files?.[0])}
              data-testid="manual-file"
            />
          )}
          <p className="note mt-1">표지를 등록하지 않으면 제목으로 만든 대체 표지가 사용돼요.</p>
          {image instanceof Blob && (
            <label htmlFor={ids.rights} className="mt-2 flex items-start gap-2 text-sm">
              <input id={ids.rights} type="checkbox" className="mt-1 size-4" checked={rights} onChange={(e) => setRights(e.target.checked)} />
              직접 촬영했거나 이용 권한이 있는 이미지예요. (공개 시 갤러리에 표시될 수 있어요)
            </label>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm font-bold text-danger" data-testid="manual-error">
            {error}
          </p>
        )}
        <div className="flex gap-2 pt-1">
          <button type="button" className="btn-secondary flex-1" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="btn-primary flex-1" disabled={busy}>
            {busy ? "저장 중…" : "직접 등록"}
          </button>
        </div>
      </form>
  );
}
