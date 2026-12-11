"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export function browserSupabase(url: string, anonKey: string): SupabaseClient {
  if (!client) {
    client = createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "rw-auth" },
    });
  }
  return client;
}

/** 기존 세션 복구 → 없으면 익명 로그인 (F-001). 실패 시 null */
export async function ensureAnonymousSession(sb: SupabaseClient): Promise<{ uid: string; token: string } | null> {
  const { data } = await sb.auth.getSession();
  if (data.session) return { uid: data.session.user.id, token: data.session.access_token };
  const { data: signed, error } = await sb.auth.signInAnonymously();
  if (error || !signed.session) return null;
  return { uid: signed.session.user.id, token: signed.session.access_token };
}

/** 현재 세션만 확인 (익명 로그인 생성 없음 — 열람 전용 화면용) */
export async function currentSession(sb: SupabaseClient): Promise<{ uid: string; token: string } | null> {
  const { data } = await sb.auth.getSession();
  return data.session ? { uid: data.session.user.id, token: data.session.access_token } : null;
}
