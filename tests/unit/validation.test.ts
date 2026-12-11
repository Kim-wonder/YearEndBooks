import { describe, expect, it } from "vitest";
import { normalizeNickname, safeFileName } from "@/lib/validation/nickname";
import { normalizeIsbn, parseSearchQuery } from "@/lib/validation/search";
import { sniffImage } from "@/lib/validation/image";
import { parseDraftInput } from "@/lib/server/review-input";
import { CATEGORY_IDS } from "@/config/categories";

describe("F-001 닉네임", () => {
  it("앞뒤 공백 제거, 1~20자", () => {
    expect(normalizeNickname("  겨울서재  ")).toEqual({ ok: true, value: "겨울서재" });
    expect(normalizeNickname("   ")).toEqual({ ok: false, code: "EMPTY" });
    expect(normalizeNickname("가".repeat(20))).toMatchObject({ ok: true });
    expect(normalizeNickname("가".repeat(21))).toEqual({ ok: false, code: "TOO_LONG" });
  });
  it("이모지는 문자 단위로 계산", () => {
    expect(normalizeNickname("📚".repeat(20))).toMatchObject({ ok: true });
  });
  it("HTML·제어문자 거부", () => {
    expect(normalizeNickname("<script>")).toEqual({ ok: false, code: "INVALID_CHARS" });
    expect(normalizeNickname("a\u0000b")).toEqual({ ok: false, code: "INVALID_CHARS" });
    expect(normalizeNickname("a‮b")).toEqual({ ok: false, code: "INVALID_CHARS" });
  });
});

describe("F-009 파일명", () => {
  it("기본 형식과 경로 구분자·제어문자 제거", () => {
    expect(safeFileName("겨울 서재", 2026)).toBe("reading-wrapped-2026-겨울_서재.png");
    expect(safeFileName("../../etc/passwd", 2026)).toBe("reading-wrapped-2026-etcpasswd.png");
    expect(safeFileName('a\\b:c*?"<>|\u0001', 2026)).toBe("reading-wrapped-2026-abc.png");
    expect(safeFileName("", 2026)).toBe("reading-wrapped-2026-my.png");
  });
});

describe("F-002 검색어", () => {
  it("ISBN 하이픈 제거 후 10/13자리", () => {
    expect(normalizeIsbn("978-89-364-3412-0")).toBe("9788936434120");
    expect(normalizeIsbn("89-364-3412-X")).toBe("893643412X");
    expect(normalizeIsbn("12345")).toBeNull();
  });
  it("자동 모드에서 ISBN 형식이면 ISBN 검색", () => {
    const r = parseSearchQuery(new URLSearchParams("q=978-89-364-3412-0"));
    expect(r).toMatchObject({ ok: true, type: "isbn", isbn: "9788936434120" });
  });
  it("1자 검색 허용, 빈 값·100자 초과 거절, 잘못된 ISBN 거절", () => {
    expect(parseSearchQuery(new URLSearchParams("q=책"))).toMatchObject({ ok: true, q: "책" });
    expect(parseSearchQuery(new URLSearchParams("q=  "))).toMatchObject({ ok: false });
    expect(parseSearchQuery(new URLSearchParams(`q=${"a".repeat(101)}`))).toMatchObject({ ok: false });
    expect(parseSearchQuery(new URLSearchParams("q=abc&type=isbn"))).toMatchObject({ ok: false });
    expect(parseSearchQuery(new URLSearchParams("q=a&type=hack&page=999"))).toMatchObject({ ok: true, type: "auto", page: 50 });
  });
});

describe("F-004 이미지 시그니처 (TC07)", () => {
  it("JPEG/PNG/WebP 만 인정, 위장 파일 거부", () => {
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(sniffImage(new TextEncoder().encode("RIFF....WEBPVP8 "))).toBe("webp");
    expect(sniffImage(new TextEncoder().encode("GIF89a"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("<svg xmlns="))).toBeNull();
    expect(sniffImage(new Uint8Array([]))).toBeNull();
  });
});

describe("PUT /api/me/review 입력 검증", () => {
  const items = () => CATEGORY_IDS.map((c) => ({ categoryId: c, status: "empty" }));
  const uuid = "123e4567-e89b-42d3-a456-426614174000";
  it("정상 입력", () => {
    const it = items();
    it[0] = { categoryId: "C01", status: "selected", bookId: uuid } as never;
    it[1] = { categoryId: "C02", status: "manual", title: " 제목 ", author: "" } as never;
    const r = parseDraftInput({ year: 2026, nickname: " n ", theme: "forest", revision: null, items: it });
    expect(r.items[1]).toMatchObject({ title: "제목", author: null, coverAssetId: null });
    expect(r.nickname).toBe("n");
  });
  it("잘못된 입력은 400", () => {
    const bad = (b: unknown) => expect(() => parseDraftInput(b)).toThrowError();
    bad(null);
    bad({ year: 2025, nickname: "", theme: "forest", items: items() });
    bad({ year: 2026, nickname: "", theme: "pink", items: items() });
    bad({ year: 2026, nickname: "<b>", theme: "forest", items: items() });
    bad({ year: 2026, nickname: "", theme: "forest", items: items().slice(0, 8) });
    const swapped = items();
    swapped[0].categoryId = "C02";
    bad({ year: 2026, nickname: "", theme: "forest", items: swapped });
    const fakeBook = items();
    fakeBook[0] = { categoryId: "C01", status: "selected", bookId: "not-uuid" } as never;
    bad({ year: 2026, nickname: "", theme: "forest", items: fakeBook });
    const longTitle = items();
    longTitle[0] = { categoryId: "C01", status: "manual", title: "가".repeat(151) } as never;
    bad({ year: 2026, nickname: "", theme: "forest", items: longTitle });
  });
});
