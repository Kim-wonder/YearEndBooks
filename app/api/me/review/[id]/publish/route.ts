import { route, ok, HttpError, mapDbError, isUuid, readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { requireUser } from "@/lib/server/supabase";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>("me.review.publish", async (req, ctx) => {
  const { client, uid } = await requireUser(req);
  rateLimit("publish", uid);
  const { id } = await ctx.params;
  if (!isUuid(id)) throw new HttpError(404, "NOT_FOUND", "결산을 찾을 수 없어요.");
  const body = (await readJson(req)) as { consent?: unknown; revision?: unknown };
  if (body?.consent !== true) throw new HttpError(400, "CONSENT_REQUIRED", "공개 동의가 필요해요.");
  const revision = Number(body.revision);
  if (!Number.isInteger(revision) || revision < 1) throw new HttpError(400, "VALIDATION_ERROR", "revision 값이 올바르지 않아요.");
  // 멱등성: 같은 리뷰·같은 revision 의 재요청은 DB 에서 기존 결과를 반환한다 (중복 공개 없음)
  const { data, error } = await client.rpc("publish_review", { p_review_id: id, p_revision: revision, p_consent: true });
  if (error) throw mapDbError(error);
  return ok(data);
});
