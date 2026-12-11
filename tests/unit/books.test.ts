import { describe, expect, it, vi } from "vitest";
import { yes24Provider, YES24_ENDPOINT } from "@/lib/books/yes24";
import { nlProvider } from "@/lib/books/nl";
import { demoProvider } from "@/lib/books/demo";
import { ProviderError } from "@/lib/books/types";
import { signBook, verifyBook } from "@/lib/books/sign";
import { toStandard } from "@/lib/books";
import { safeHttpsUrl, cleanText } from "@/lib/books/sanitize";
import { parseSearchQuery } from "@/lib/validation/search";

const q = (s: string) => {
  const r = parseSearchQuery(new URLSearchParams(s));
  if (!r.ok) throw new Error(r.message);
  return r;
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// ※ 아래 응답은 공식 문서 스키마를 따른 테스트용 가상 데이터이며 실제 API 응답이 아니다.
const yesBody = {
  success: true,
  message: "성공",
  errorCode: null,
  data: {
    currentPage: 1,
    pageSize: 20,
    totalCount: 45,
    items: [
      {
        itemId: 101,
        title: "<b>데미안</b>",
        author: "헤르만 헤세",
        publisher: "민음사",
        isbn13: "9788937460449",
        publishDate: "2000-12-20",
        cover: "http://image.yes24.com/goods/101/XL",
        link: "https://www.yes24.com/product/goods/101",
        adultYn: "N",
      },
      { itemId: 102, title: "성인 도서", adultYn: "Y" },
      { itemId: 103, title: "외부 표지", cover: "https://evil.example.com/x.jpg", link: "javascript:alert(1)" },
    ],
  },
};

describe("예스24 어댑터 (공식 문서 기준, mock 응답)", () => {
  it("요청 형식: X-Api-Key 헤더, query/page/pageSize/category", async () => {
    const f = vi.fn(async () => json(200, yesBody));
    await yes24Provider("KEY", ["image.yes24.com"]).search(q("q=데미안"), { fetch: f as unknown as typeof fetch });
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url).startsWith(YES24_ENDPOINT)).toBe(true);
    expect(url.searchParams.get("query")).toBe("데미안");
    expect(url.searchParams.get("pageSize")).toBe("20");
    expect((init.headers as Record<string, string>)["X-Api-Key"]).toBe("KEY");
  });
  it("표준 도서 객체로 변환, HTML 제거, 성인 상품 제외, 허용 외 표지·링크 제거, https 승격", async () => {
    const r = await yes24Provider("K", ["image.yes24.com"]).search(q("q=데미안"), { fetch: (async () => json(200, yesBody)) as unknown as typeof fetch });
    expect(r.items).toHaveLength(2);
    expect(r.items[0]).toEqual({
      source: "yes24",
      sourceBookId: "101",
      isbn: "9788937460449",
      title: "데미안",
      author: "헤르만 헤세",
      publisher: "민음사",
      publishDate: "2000-12-20",
      coverUrl: "https://image.yes24.com/goods/101/XL",
      link: "https://www.yes24.com/product/goods/101",
    });
    expect(r.items[1].coverUrl).toBeNull();
    expect(r.items[1].link).toBeNull();
    expect(r).toMatchObject({ page: 1, hasNext: true, total: 45 });
  });
  it("404 SEARCH_001 → 빈 결과 (오류와 구분)", async () => {
    const r = await yes24Provider("K", []).search(q("q=zzz"), {
      fetch: (async () => json(404, { success: false, errorCode: "SEARCH_001", data: null })) as unknown as typeof fetch,
    });
    expect(r.items).toEqual([]);
  });
  it.each([
    [429, "RATE_LIMITED"],
    [401, "PROVIDER_AUTH"],
    [502, "PROVIDER_UNAVAILABLE"],
    [504, "PROVIDER_UNAVAILABLE"],
  ])("HTTP %i → %s (TC04)", async (status, code) => {
    await expect(
      yes24Provider("K", []).search(q("q=a"), { fetch: (async () => json(status, { success: false })) as unknown as typeof fetch }),
    ).rejects.toMatchObject({ code });
  });
  it("네트워크 오류·타임아웃 → PROVIDER_UNAVAILABLE", async () => {
    const err = await yes24Provider("K", [])
      .search(q("q=a"), {
        fetch: (async () => {
          throw new DOMException("timeout", "TimeoutError");
        }) as unknown as typeof fetch,
      })
      .catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.code).toBe("PROVIDER_UNAVAILABLE");
  });
  it("ISBN 검색 시 정확히 일치하는 판본 우선", async () => {
    const r = await yes24Provider("K", ["image.yes24.com"]).search(q("q=9788937460449"), {
      fetch: (async () => json(200, yesBody)) as unknown as typeof fetch,
    });
    expect(r.items.map((b) => b.isbn)).toEqual(["9788937460449"]);
  });
});

describe("국립중앙도서관 어댑터 (문서 기반 mock)", () => {
  it("TITLE/AUTHOR/EA_ISBN/TITLE_URL 매핑, 제목 0건이면 저자로 재검색", async () => {
    const calls: string[] = [];
    const f = (async (u: URL) => {
      calls.push(String(u));
      if (u.searchParams.get("title")) return json(200, { TOTAL_COUNT: "0", docs: [] });
      return json(200, {
        TOTAL_COUNT: "1",
        docs: [{ TITLE: "토지", AUTHOR: "박경리", EA_ISBN: "9788934911111", PUBLISHER: "다산", TITLE_URL: "http://seoji.nl.go.kr/x.jpg" }],
      });
    }) as unknown as typeof fetch;
    const r = await nlProvider("K", ["seoji.nl.go.kr"]).search(q("q=박경리"), { fetch: f });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("cert_key=K");
    expect(r.items[0]).toMatchObject({ title: "토지", author: "박경리", isbn: "9788934911111", coverUrl: "https://seoji.nl.go.kr/x.jpg" });
  });
  it("인증 오류 코드 011 → PROVIDER_AUTH", async () => {
    await expect(
      nlProvider("K", []).search(q("q=a&type=title"), { fetch: (async () => json(200, { RESULT: "ERROR", ERR_CODE: "011" })) as unknown as typeof fetch }),
    ).rejects.toMatchObject({ code: "PROVIDER_AUTH" });
  });
});

describe("데모 어댑터", () => {
  it("샘플 도서에서 부분 일치", async () => {
    const r = await demoProvider.search(q("q=편의점"), {});
    expect(r.items.map((b) => b.title)).toEqual(["불편한 편의점"]);
    expect(r.items[0].source).toBe("demo");
  });
});

describe("서명·표지 정책 (사용자 입력 coverUrl 불신)", () => {
  const raw = {
    source: "yes24",
    sourceBookId: "1",
    isbn: null,
    title: "t",
    author: null,
    publisher: null,
    publishDate: null,
    coverUrl: "https://image.yes24.com/1",
    link: null,
  };
  it("서명 검증 성공·위변조 실패", () => {
    const tok = signBook(raw, "display", "secret");
    expect(verifyBook(raw, "display", tok, "secret")).toBe(true);
    expect(verifyBook({ ...raw, coverUrl: "https://evil.example/x" }, "display", tok, "secret")).toBe(false);
    expect(verifyBook(raw, "full", tok, "secret")).toBe(false);
    expect(verifyBook(raw, "display", tok, "other")).toBe(false);
    expect(verifyBook(raw, "display", "", "secret")).toBe(false);
  });
  it("정책 none 이면 표지 URL 제거", () => {
    const s = toStandard(raw, "none", "k");
    expect(s.coverUrl).toBeNull();
    expect(s.coverPolicy).toBe("none");
    expect(toStandard({ ...raw, coverUrl: null }, "full", "k").coverPolicy).toBe("none");
    expect(toStandard(raw, "display", "k").coverPolicy).toBe("display");
  });
  it("URL·텍스트 정화", () => {
    expect(safeHttpsUrl("javascript:alert(1)", ["a.com"])).toBeNull();
    expect(safeHttpsUrl("https://a.com.evil.net/x", ["a.com"])).toBeNull();
    expect(safeHttpsUrl("https://img.a.com/x", ["a.com"])).toBe("https://img.a.com/x");
    expect(safeHttpsUrl("https://user:pw@a.com/x", ["a.com"])).toBeNull();
    expect(cleanText("<script>x</script>제목&amp;", 100)).toBe("x제목&");
  });
});
