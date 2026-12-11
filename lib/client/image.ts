import { LIMITS } from "@/config/site";
import { sniffImage } from "@/lib/validation/image";

export type ImageCheck = { ok: true; blob: Blob; width: number; height: number } | { ok: false; message: string };

/**
 * 첨부 파일 검증 + 재인코딩 (F-004)
 * 크기 ≤5MB, 실제 시그니처 JPEG/PNG/WebP, 디코딩 가능 여부 확인 후
 * 긴 변 1200px JPEG 로 다시 그려 메타데이터(EXIF 위치 정보 등)를 제거한다.
 */
export async function prepareCoverImage(file: File): Promise<ImageCheck> {
  if (file.size > LIMITS.uploadMaxBytes) return { ok: false, message: "5MB 이하 이미지만 첨부할 수 있어요." };
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!sniffImage(head)) return { ok: false, message: "JPEG, PNG, WebP 이미지만 첨부할 수 있어요." };
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { ok: false, message: "손상되었거나 읽을 수 없는 이미지예요." };
  }
  if (!bmp.width || !bmp.height) return { ok: false, message: "손상되었거나 읽을 수 없는 이미지예요." };
  const ratio = Math.min(1, LIMITS.coverMaxEdge / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * ratio));
  const h = Math.max(1, Math.round(bmp.height * ratio));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, w, h);
  c.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.86));
  if (!blob) return { ok: false, message: "이미지를 처리하지 못했어요." };
  return { ok: true, blob, width: w, height: h };
}
