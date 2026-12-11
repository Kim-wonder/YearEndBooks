// PNG 저장 (F-009): 실제 저장 여부를 확인할 수 없는 경우 성공으로 표시하지 않는다.
export type SaveOutcome =
  | { kind: "shared" } // 공유 시트를 열었음 (사용자가 '이미지 저장' 선택 필요)
  | { kind: "download-started" } // 브라우저 다운로드 시작 요청
  | { kind: "manual"; url: string } // 길게 눌러 저장 안내 필요 (iOS 등)
  | { kind: "cancelled" };

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isMobile(): boolean {
  return typeof navigator !== "undefined" && (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || isIOS());
}

export async function savePng(blob: Blob, filename: string): Promise<SaveOutcome> {
  const file = new File([blob], filename, { type: "image/png" });
  if (isMobile() && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return { kind: "shared" };
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return { kind: "cancelled" };
      // 공유 실패 시 아래 대체 경로로 진행
    }
  }
  const url = URL.createObjectURL(blob);
  if (isIOS()) return { kind: "manual", url }; // iOS Safari: 다운로드 속성 지원이 불안정 → 길게 눌러 저장 안내
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return { kind: "download-started" };
}
