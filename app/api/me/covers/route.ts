import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { route, ok, HttpError } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { requireUser } from "@/lib/server/supabase";
import { sniffImage } from "@/lib/validation/image";
import { LIMITS } from "@/config/site";
import { COVER_BUCKET } from "@/lib/server/covers";

export const runtime = "nodejs";

/**
 * 직접 첨부 표지 업로드 (공개에 필요한 경우에만 클라이언트가 호출)
 *  - 크기 ≤ 5MB, 실제 시그니처 JPEG/PNG/WebP 만 허용
 *  - 디코딩 검증 후 긴 변 1200px JPEG 로 재인코딩 → EXIF 등 메타데이터 제거
 *  - 비공개 bucket covers/{uid}/{assetId}.jpg 로 저장 (Storage RLS 로 본인 폴더만 쓰기 가능)
 */
export const POST = route("me.covers.post", async (req) => {
  const { client, uid } = await requireUser(req);
  rateLimit("upload", uid);
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > LIMITS.uploadMaxBytes + 64 * 1024) throw new HttpError(413, "INVALID_UPLOAD", "5MB 이하 이미지만 첨부할 수 있어요.");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "INVALID_UPLOAD", "파일을 읽을 수 없어요.");
  }
  const file = form.get("file");
  if (!(file instanceof Blob)) throw new HttpError(400, "INVALID_UPLOAD", "파일이 없어요.");
  if (file.size > LIMITS.uploadMaxBytes) throw new HttpError(413, "INVALID_UPLOAD", "5MB 이하 이미지만 첨부할 수 있어요.");
  const input = new Uint8Array(await file.arrayBuffer());
  if (!sniffImage(input)) throw new HttpError(415, "INVALID_UPLOAD", "JPEG, PNG, WebP 이미지만 첨부할 수 있어요.");

  let output: Buffer;
  try {
    output = await sharp(input, { limitInputPixels: 40_000_000, failOn: "error" })
      .rotate()
      .resize({ width: LIMITS.coverMaxEdge, height: LIMITS.coverMaxEdge, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new HttpError(415, "INVALID_UPLOAD", "손상되었거나 읽을 수 없는 이미지예요.");
  }

  const assetId = randomUUID();
  const { error } = await client.storage
    .from(COVER_BUCKET)
    .upload(`${uid}/${assetId}.jpg`, output, { contentType: "image/jpeg", upsert: false, cacheControl: "3600" });
  if (error) throw new HttpError(500, "INTERNAL_ERROR", "표지 업로드에 실패했어요. 다시 시도해 주세요.");
  return ok({ assetId }, { status: 201 });
});
