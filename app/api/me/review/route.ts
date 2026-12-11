import { route, ok, HttpError, mapDbError, readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { requireUser } from "@/lib/server/supabase";
import { parseDraftInput } from "@/lib/server/review-input";
import { cleanupOrphanCovers } from "@/lib/server/covers";
import { SITE } from "@/config/site";

export const runtime = "nodejs";

export const GET = route("me.review.get", async (req) => {
  const { client, uid } = await requireUser(req);
  rateLimit("read", uid);
  const year = Number(new URL(req.url).searchParams.get("year") ?? SITE.year);
  if (year !== SITE.year) throw new HttpError(400, "VALIDATION_ERROR", "지원하지 않는 연도예요.");
  const { data, error } = await client.rpc("get_my_review", { p_year: year });
  if (error) throw mapDbError(error);
  return ok(data ?? null);
});

export const PUT = route("me.review.put", async (req) => {
  const { client, uid } = await requireUser(req);
  rateLimit("write", uid);
  const input = parseDraftInput(await readJson(req));
  const { data, error } = await client.rpc("save_review_draft", {
    p_year: input.year,
    p_nickname: input.nickname,
    p_theme: input.theme,
    p_items: input.items,
    p_base_revision: input.revision,
  });
  if (error) throw mapDbError(error);
  // 오래된 미참조 첨부 파일 정리 (실패해도 저장 결과에는 영향 없음)
  await cleanupOrphanCovers(client, uid).catch(() => {});
  return ok(data);
});
