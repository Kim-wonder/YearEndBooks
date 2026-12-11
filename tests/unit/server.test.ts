import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { isPrivateAddress, validateRemoteUrl } from "@/lib/server/remote-image";
import { decodeCursor, encodeCursor } from "@/lib/server/cursor";
import { decorateSnapshot } from "@/lib/server/snapshot";
import { mapDbError } from "@/lib/server/http";
import { __resetRateLimit, rateLimit } from "@/lib/server/rate-limit";
import type { PublicSnapshot } from "@/types";

const ENV_KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "BOOK_PROVIDER", "YES24_API_KEY", "NL_API_KEY", "BOOK_COVER_POLICY"];
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of ENV_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  __resetRateLimit();
});
afterEach(() => {
  for (const k of ENV_KEYS) if (saved[k] === undefined) delete process.env[k];
  else process.env[k] = saved[k];
});

describe("SSRF 방지 (TC22, TC24)", () => {
  it("사설·루프백·메타데이터 주소 차단", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"])
      expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "211.115.1.1", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("https·허용 도메인만, IP 직접 지정·인증정보·포트 거부", () => {
    const hosts = ["image.yes24.com"];
    expect(validateRemoteUrl("https://image.yes24.com/goods/1/XL", hosts).hostname).toBe("image.yes24.com");
    for (const bad of [
      "http://image.yes24.com/a",
      "https://evil.com/a",
      "https://image.yes24.com.evil.com/a",
      "https://127.0.0.1/a",
      "https://u:p@image.yes24.com/a",
      "https://image.yes24.com:8443/a",
      "file:///etc/passwd",
      null,
    ])
      expect(() => validateRemoteUrl(bad as string, hosts), String(bad)).toThrow();
  });
});

describe("커서", () => {
  it("왕복 및 변조 거부", () => {
    const c = encodeCursor("2026-12-04T01:02:03.456789+00:00", "123e4567-e89b-42d3-a456-426614174000");
    expect(decodeCursor(c)).toEqual({ publishedAt: "2026-12-04T01:02:03.456789+00:00", reviewId: "123e4567-e89b-42d3-a456-426614174000" });
    expect(decodeCursor("garbage")).toBeNull();
    expect(decodeCursor(Buffer.from('["x","y"]').toString("base64url"))).toBeNull();
    expect(decodeCursor(null)).toBeNull();
  });
});

describe("공개 스냅샷 응답 가공", () => {
  const snap: PublicSnapshot = {
    schemaVersion: 1,
    reviewId: "r1",
    year: 2026,
    nickname: "n",
    theme: "night",
    bookCount: 2,
    publishedAt: "2026-12-04T00:00:00Z",
    items: [
      { categoryId: "C01", status: "selected", title: "a", author: null, publisher: null, isbn: null, source: "yes24", link: null, cover: { type: "remote", url: "https://image.yes24.com/1" } },
      { categoryId: "C02", status: "manual", title: "b", author: null, publisher: null, isbn: null, source: null, link: null, cover: { type: "asset" } },
    ],
  };
  it("asset 은 제한된 서버 경로로, remote 는 full 정책일 때만 프록시", () => {
    const full = decorateSnapshot(snap, "full");
    expect(full.items[0].cover).toEqual({ type: "remote", url: "/api/covers/proxy?url=https%3A%2F%2Fimage.yes24.com%2F1" });
    expect(full.items[1].cover).toEqual({ type: "asset", url: "/api/gallery/r1/covers/C02" });
    expect(decorateSnapshot(snap, "display").items[0].cover).toEqual({ type: "placeholder" });
  });
});

describe("DB 오류 매핑 — 내부 메시지 비노출", () => {
  it.each([
    ["AUTH_REQUIRED", 401],
    ["FORBIDDEN", 403],
    ["NOT_FOUND", 404],
    ["REVISION_CONFLICT", 409],
    ["CONSENT_REQUIRED", 400],
    ["VALIDATION_ERROR:books", 400],
  ])("%s → %i", (msg, status) => {
    expect(mapDbError({ message: msg }).status).toBe(status);
  });
  it("알 수 없는 SQL 오류는 500 일반 메시지", () => {
    const e = mapDbError({ message: 'relation "secret_table" does not exist' });
    expect(e.status).toBe(500);
    expect(e.message).not.toContain("secret_table");
  });
});

describe("요청 제한 (NFR-08)", () => {
  it("분당 한도 초과 시 429", () => {
    for (let i = 0; i < 30; i++) rateLimit("search", "ip1");
    expect(() => rateLimit("search", "ip1")).toThrowError(expect.objectContaining({ status: 429 }));
    expect(() => rateLimit("search", "ip2")).not.toThrow();
  });
});

describe("Route Handlers", () => {
  const req = (url: string, init?: RequestInit) => new NextRequest(new URL(url, "http://localhost"), init as never);

  it("검색: 데모 모드는 샘플 결과 + 서명", async () => {
    const { GET } = await import("@/app/api/books/search/route");
    const res = await GET(req("/api/books/search?q=아몬드"), undefined as never);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.items[0]).toMatchObject({ title: "아몬드", source: "demo" });
    expect(body.data.items[0].token).toBeTruthy();
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });
  it("검색: 운영 모드에서 키 미설정이면 503 PROVIDER_NOT_CONFIGURED (샘플 사용 금지)", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    const { GET } = await import("@/app/api/books/search/route");
    const res = await GET(req("/api/books/search?q=아몬드"), undefined as never);
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("PROVIDER_NOT_CONFIGURED");
  });
  it("검색: BOOK_PROVIDER=yes24 이지만 키가 없으면 미연동", async () => {
    process.env.BOOK_PROVIDER = "yes24";
    const { GET } = await import("@/app/api/books/search/route");
    const res = await GET(req("/api/books/search?q=a"), undefined as never);
    expect((await res.json()).error.code).toBe("PROVIDER_NOT_CONFIGURED");
  });
  it("검색: 빈 검색어 400", async () => {
    const { GET } = await import("@/app/api/books/search/route");
    const res = await GET(req("/api/books/search?q="), undefined as never);
    expect(res.status).toBe(400);
  });
  it("공개 API: 토큰 없으면 401 (미인증 공개 요청 거부, TC01/F-001)", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    const { POST } = await import("@/app/api/me/review/[id]/publish/route");
    const res = await POST(
      req("/api/me/review/123e4567-e89b-42d3-a456-426614174000/publish", { method: "POST", body: JSON.stringify({ consent: true, revision: 1 }) }),
      { params: Promise.resolve({ id: "123e4567-e89b-42d3-a456-426614174000" }) },
    );
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("AUTH_REQUIRED");
  });
  it("표지 프록시: full 정책이 아니면 403", async () => {
    const { GET } = await import("@/app/api/covers/proxy/route");
    const res = await GET(req("/api/covers/proxy?url=https://image.yes24.com/1"), undefined as never);
    expect(res.status).toBe(403);
  });
  it("표지 프록시: full 이어도 허용 외 도메인 403", async () => {
    process.env.BOOK_COVER_POLICY = "full";
    process.env.YES24_API_KEY = "k";
    const { GET } = await import("@/app/api/covers/proxy/route");
    const res = await GET(req("/api/covers/proxy?url=https://169.254.169.254/latest"), undefined as never);
    expect(res.status).toBe(403);
  });
  it("갤러리: 데모 모드에서는 서버 갤러리 503 (로컬 데모 갤러리 사용)", async () => {
    const { GET } = await import("@/app/api/gallery/route");
    const res = await GET(req("/api/gallery"), undefined as never);
    expect(res.status).toBe(503);
  });
});
