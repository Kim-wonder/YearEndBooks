import { route, HttpError, isUuid, clientIp } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { anonClient } from "@/lib/server/supabase";
import { isCategoryId } from "@/config/categories";
import { COVER_BUCKET } from "@/lib/server/covers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; categoryId: string }> };

/** 공개 스냅샷에 포함된 직접 첨부 표지만 제공. 공개 해제·삭제 시 즉시 404 */
export const GET = route<Ctx>("gallery.cover", async (req, ctx) => {
  rateLimit("proxy", clientIp(req));
  const { id, categoryId } = await ctx.params;
  const nf = new HttpError(404, "NOT_FOUND", "이미지를 찾을 수 없어요.");
  if (!isUuid(id) || !isCategoryId(categoryId)) throw nf;
  const client = anonClient();
  const { data: path, error } = await client.rpc("get_public_cover_path", { p_review_id: id, p_category_id: categoryId });
  if (error || typeof path !== "string" || !path) throw nf;
  const { data: blob, error: dlErr } = await client.storage.from(COVER_BUCKET).download(path);
  if (dlErr || !blob) throw nf;
  return new Response(blob, {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
});
