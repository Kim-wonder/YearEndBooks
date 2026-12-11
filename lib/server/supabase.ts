import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "./env";
import { HttpError } from "./http";

const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

function base() {
  const e = serverEnv();
  if (!e.supabaseUrl || !e.supabaseAnonKey) {
    throw new HttpError(503, "NOT_CONFIGURED", "서버 저장소가 연결되지 않은 데모 모드예요.");
  }
  return e;
}

export function anonClient(): SupabaseClient {
  const e = base();
  return createClient(e.supabaseUrl!, e.supabaseAnonKey!, opts);
}

/** 사용자 JWT 를 그대로 전달 → DB 에서 auth.uid() / RLS 가 적용된다 */
export function userClient(token: string): SupabaseClient {
  const e = base();
  return createClient(e.supabaseUrl!, e.supabaseAnonKey!, {
    ...opts,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

/** service role — books upsert 등 최소 경로에서만 사용 */
export function serviceClient(): SupabaseClient {
  const e = base();
  if (!e.serviceRoleKey) throw new HttpError(503, "NOT_CONFIGURED", "서버 설정이 완료되지 않았어요.");
  return createClient(e.supabaseUrl!, e.serviceRoleKey, opts);
}

export function bearer(req: Request): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+([A-Za-z0-9\-_.]+)$/.exec(h);
  return m ? m[1] : null;
}

export async function requireUser(req: Request) {
  const token = bearer(req);
  if (!token) throw new HttpError(401, "AUTH_REQUIRED", "세션이 필요해요. 페이지를 새로고침해 주세요.");
  const client = userClient(token);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "AUTH_REQUIRED", "세션이 만료되었어요. 페이지를 새로고침해 주세요.");
  return { client, uid: data.user.id, token };
}

/** 토큰이 있으면 사용자 클라이언트, 없으면 anon 클라이언트 (공개 조회용) */
export function optionalUserClient(req: Request): SupabaseClient {
  const token = bearer(req);
  return token ? userClient(token) : anonClient();
}
