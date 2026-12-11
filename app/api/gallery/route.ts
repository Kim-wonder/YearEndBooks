import { route, ok, HttpError, mapDbError, clientIp } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { anonClient } from "@/lib/server/supabase";
import { decodeCursor, encodeCursor } from "@/lib/server/cursor";
import { decorateSnapshot } from "@/lib/server/snapshot";
import { serverEnv } from "@/lib/server/env";
import { LIMITS, SITE } from "@/config/site";
import type { PublicSnapshot } from "@/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 공개 갤러리 목록 — 인증 불필요, 공개 스냅샷만 반환 */
export const GET = route("gallery.list", async (req) => {
  rateLimit("read", clientIp(req));
  const sp = new URL(req.url).searchParams;
  const year = Number(sp.get("year") ?? SITE.year);
  if (year !== SITE.year) throw new HttpError(400, "VALIDATION_ERROR", "지원하지 않는 연도예요.");
  const limit = Math.min(24, Math.max(1, Number(sp.get("limit") ?? LIMITS.galleryPageSize) || LIMITS.galleryPageSize));
  const rawCursor = sp.get("cursor");
  const cursor = decodeCursor(rawCursor);
  if (rawCursor && !cursor) throw new HttpError(400, "VALIDATION_ERROR", "잘못된 페이지 정보예요.");
  const { data, error } = await anonClient().rpc("list_public_reviews", {
    p_year: year,
    p_cursor_published_at: cursor?.publishedAt ?? null,
    p_cursor_id: cursor?.reviewId ?? null,
    p_limit: limit,
  });
  if (error) throw mapDbError(error);
  const rows = ((data as PublicSnapshot[]) ?? []).filter(Boolean);
  const policy = serverEnv().coverPolicy;
  const last = rows[rows.length - 1];
  return ok({
    items: rows.map((s) => decorateSnapshot(s, policy)),
    nextCursor: rows.length === limit && last ? encodeCursor(last.publishedAt, last.reviewId) : null,
  });
});
