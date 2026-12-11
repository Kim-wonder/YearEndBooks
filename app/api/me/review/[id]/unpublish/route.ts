import { route, ok, HttpError, mapDbError, isUuid } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { requireUser } from "@/lib/server/supabase";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>("me.review.unpublish", async (req, ctx) => {
  const { client, uid } = await requireUser(req);
  rateLimit("publish", uid);
  const { id } = await ctx.params;
  if (!isUuid(id)) throw new HttpError(404, "NOT_FOUND", "결산을 찾을 수 없어요.");
  const { data, error } = await client.rpc("unpublish_review", { p_review_id: id });
  if (error) throw mapDbError(error);
  return ok(data);
});
