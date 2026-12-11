import { route, ok, HttpError, mapDbError, isUuid, clientIp } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { anonClient, optionalUserClient } from "@/lib/server/supabase";
import { decorateSnapshot } from "@/lib/server/snapshot";
import { serverEnv } from "@/lib/server/env";
import type { PublicSnapshot } from "@/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const NOT_FOUND = () => new HttpError(404, "NOT_FOUND", "공개되지 않았거나 존재하지 않는 책장이에요.");

/** 공개 상세: 비공개·삭제·없는 ID 는 동일한 404 (존재 여부 비노출). 소유자에게만 isOwner=true */
export const GET = route<Ctx>("gallery.detail", async (req, ctx) => {
  rateLimit("read", clientIp(req));
  const { id } = await ctx.params;
  if (!isUuid(id)) throw NOT_FOUND();
  let { data, error } = await optionalUserClient(req).rpc("get_public_review", { p_review_id: id });
  if (error && mapDbError(error).status === 401) {
    // 만료된 세션이어도 공개 글은 읽을 수 있어야 한다 (인증 상실 → 읽기 전용)
    ({ data, error } = await anonClient().rpc("get_public_review", { p_review_id: id }));
  }
  if (error) throw mapDbError(error);
  const r = data as { snapshot: PublicSnapshot | null; isOwner: boolean; isPublic: boolean } | null;
  if (!r) throw NOT_FOUND();
  return ok({
    snapshot: r.snapshot ? decorateSnapshot(r.snapshot, serverEnv().coverPolicy) : null,
    isOwner: r.isOwner,
    isPublic: r.isPublic,
  });
});
