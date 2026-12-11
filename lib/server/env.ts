import "server-only";
import type { AppMode, CoverPolicy, PublicConfig } from "@/types";
import { SITE } from "@/config/site";
import { createHash } from "node:crypto";

export type ProviderId = "yes24" | "nl" | "demo" | "none";

function readPolicy(): CoverPolicy {
  const v = (process.env.BOOK_COVER_POLICY ?? "display").toLowerCase();
  return v === "none" || v === "full" ? v : "display";
}

export function serverEnv() {
  return {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || null,
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || null,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null,
    bookProvider: (process.env.BOOK_PROVIDER ?? "").trim().toLowerCase(),
    yes24Key: process.env.YES24_API_KEY?.trim() || null,
    yes24Category: process.env.YES24_CATEGORY?.trim() || "BOOK",
    nlKey: process.env.NL_API_KEY?.trim() || null,
    coverPolicy: readPolicy(),
    signingSecret: process.env.BOOK_SIGNING_SECRET?.trim() || null,
    coverAllowedHosts: (process.env.COVER_ALLOWED_HOSTS ?? "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  };
}

export function appMode(): AppMode {
  const e = serverEnv();
  return e.supabaseUrl && e.supabaseAnonKey ? "supabase" : "demo";
}

export function activeProvider(): ProviderId {
  const e = serverEnv();
  const mode = appMode();
  if (e.bookProvider === "yes24") return e.yes24Key ? "yes24" : "none";
  if (e.bookProvider === "nl") return e.nlKey ? "nl" : "none";
  if (e.bookProvider === "demo") return mode === "demo" ? "demo" : "none"; // 운영 모드에서 샘플 도서 금지
  if (e.yes24Key) return "yes24";
  if (e.nlKey) return "nl";
  return mode === "demo" ? "demo" : "none";
}

export const PROVIDER_LABEL: Record<ProviderId, string | null> = {
  yes24: "예스24",
  nl: "국립중앙도서관",
  demo: "데모 샘플",
  none: null,
};

export const DEFAULT_COVER_HOSTS: Record<ProviderId, string[]> = {
  yes24: ["image.yes24.com"],
  nl: ["nl.go.kr", "www.nl.go.kr", "seoji.nl.go.kr"],
  demo: [],
  none: [],
};

export function allowedCoverHosts(provider: ProviderId = activeProvider()): string[] {
  const extra = serverEnv().coverAllowedHosts;
  return Array.from(new Set([...DEFAULT_COVER_HOSTS[provider], ...extra]));
}

/** 공급자 응답 서명용 비밀값. 미설정 시 service role key 에서 파생(서버 전용) */
export function signingSecret(): string | null {
  const e = serverEnv();
  if (e.signingSecret) return e.signingSecret;
  if (e.serviceRoleKey) return createHash("sha256").update(`rw-book-sign:${e.serviceRoleKey}`).digest("hex");
  if (appMode() === "demo") return "demo-only-not-secret";
  return null;
}

export function publicConfig(): PublicConfig {
  const e = serverEnv();
  const provider = activeProvider();
  return {
    mode: appMode(),
    bookProvider: provider,
    bookProviderLabel: PROVIDER_LABEL[provider],
    coverPolicy: provider === "demo" ? "none" : e.coverPolicy,
    year: SITE.year,
    supabaseUrl: e.supabaseUrl,
    supabaseAnonKey: e.supabaseAnonKey,
  };
}
