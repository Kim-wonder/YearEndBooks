import { route, ok, HttpError, mapDbError, isUuid } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { requireUser } from "@/lib/server/supabase";
import { COVER_BUCKET } from "@/lib/server/covers";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** 영구 삭제: 리뷰·항목·공개 스냅샷 삭제 후 관련 표지 파일 정리 */
export const DELETE = route<Ctx>("me.review.delete", async (req, ctx) => {
  const { client, uid } = await requireUser(req);
  rateLimit("publish", uid);
  const { id } = await ctx.params;
  if (!isUuid(id)) throw new HttpError(404, "NOT_FOUND", "결산을 찾을 수 없어요.");
  const { data, error } = await client.rpc("delete_review", { p_review_id: id });
  if (error) throw mapDbError(error);
  const paths = ((data as { paths?: string[] })?.paths ?? []).filter((p) => p.startsWith(`${uid}/`));
  if (paths.length) {
    const { error: rmErr } = await client.storage.from(COVER_BUCKET).remove(paths);
    if (rmErr) console.warn(JSON.stringify({ level: "warn", route: "me.review.delete", code: "STORAGE_CLEANUP_FAILED" }));
  }
  return ok({ deleted: true });
});
