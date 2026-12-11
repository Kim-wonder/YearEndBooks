import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export const COVER_BUCKET = "covers";
const ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;

/** 본인 폴더에서 어떤 결산도 참조하지 않는 24시간 이상 된 파일 삭제 (참조 중인 자산은 삭제하지 않음) */
export async function cleanupOrphanCovers(client: SupabaseClient, uid: string) {
  const { data: refs, error } = await client.rpc("my_referenced_cover_paths");
  if (error) return;
  const referenced = new Set<string>((refs as string[]) ?? []);
  const { data: files } = await client.storage.from(COVER_BUCKET).list(uid, { limit: 100 });
  const now = Date.now();
  const stale = (files ?? [])
    .map((f) => ({ path: `${uid}/${f.name}`, created: Date.parse(f.created_at ?? "") }))
    .filter((f) => !referenced.has(f.path) && Number.isFinite(f.created) && now - f.created > ORPHAN_AGE_MS)
    .map((f) => f.path);
  if (stale.length) await client.storage.from(COVER_BUCKET).remove(stale);
}
