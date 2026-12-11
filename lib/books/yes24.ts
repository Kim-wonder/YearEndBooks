import { ProviderError, type BookProvider, type RawBook } from "./types";
import { cleanIsbn, cleanText, safeHttpsUrl } from "./sanitize";
import { LIMITS } from "@/config/site";

/**
 * 예스24 Open API 어댑터
 * 문서: https://developers.yes24.com/api-doc/goods-item-list (2026-12-04 확인)
 *  - GET https://apis.yes24.com/v1/goods/itemList?query=&page=&pageSize=&category=
 *  - 인증 헤더 X-Api-Key
 *  - 응답 { success, message, errorCode, data: { items[], currentPage, pageSize, totalCount } }
 *  - 404 SEARCH_001 = 결과 없음, 401 AUTH_00x, 429 = 호출 한도 초과, 502/504 = 상위 장애
 *  - 검색 대상(제목/저자/ISBN) 지정 파라미터는 없음 → query 하나로 검색
 */
export const YES24_ENDPOINT = "https://apis.yes24.com/v1/goods/itemList";
const LINK_HOSTS = ["yes24.com"];

interface Yes24Item {
  itemId?: number | string;
  title?: string;
  author?: string;
  publisher?: string;
  isbn10?: string;
  isbn13?: string;
  publishDate?: string;
  cover?: string;
  link?: string;
  adultYn?: string;
}

export function mapYes24Item(it: Yes24Item, coverHosts: string[]): RawBook | null {
  const title = cleanText(it.title, 300);
  if (!title) return null;
  if (it.adultYn === "Y") return null; // 성인 상품 제외
  return {
    source: "yes24",
    sourceBookId: it.itemId != null ? cleanText(String(it.itemId), 40) : null,
    isbn: cleanIsbn(it.isbn13) ?? cleanIsbn(it.isbn10),
    title,
    author: cleanText(it.author, 300),
    publisher: cleanText(it.publisher, 200),
    publishDate: cleanText(it.publishDate, 40),
    coverUrl: safeHttpsUrl(it.cover, coverHosts),
    link: safeHttpsUrl(it.link, LINK_HOSTS),
  };
}

export function yes24Provider(apiKey: string, coverHosts: string[], category = "BOOK"): BookProvider {
  return {
    id: "yes24",
    async search(q, { fetch: f = fetch, signal } = {}) {
      const url = new URL(YES24_ENDPOINT);
      url.searchParams.set("query", q.type === "isbn" && q.isbn ? q.isbn : q.q);
      url.searchParams.set("page", String(q.page));
      url.searchParams.set("pageSize", String(LIMITS.searchPageSize));
      url.searchParams.set("category", category);
      let res: Response;
      try {
        res = await f(url, {
          headers: { "X-Api-Key": apiKey, Accept: "application/json" },
          signal: signal ?? AbortSignal.timeout(6000),
          cache: "no-store",
          redirect: "error",
        });
      } catch {
        throw new ProviderError("PROVIDER_UNAVAILABLE", "도서 검색 서비스에 연결할 수 없어요.");
      }
      let body: { success?: boolean; errorCode?: string | null; data?: { items?: Yes24Item[]; currentPage?: number; pageSize?: number; totalCount?: number } } | null =
        null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      if (res.status === 404 && (body?.errorCode === "SEARCH_001" || body?.errorCode == null)) {
        return { items: [], page: q.page, hasNext: false, total: 0 };
      }
      if (res.status === 429) throw new ProviderError("RATE_LIMITED", "도서 검색 호출 한도를 초과했어요.");
      if (res.status === 401 || res.status === 403) throw new ProviderError("PROVIDER_AUTH", "도서 검색 인증에 실패했어요.");
      if (!res.ok || !body?.success || !body.data) {
        throw new ProviderError("PROVIDER_UNAVAILABLE", "도서 검색 서비스가 응답하지 않아요.");
      }
      const items = (body.data.items ?? []).map((it) => mapYes24Item(it, coverHosts)).filter((b): b is RawBook => !!b);
      // ISBN 검색: 정확히 일치하는 판본을 우선
      if (q.type === "isbn" && q.isbn) {
        const exact = items.filter((b) => b.isbn === q.isbn);
        if (exact.length) items.splice(0, items.length, ...exact);
      }
      const page = body.data.currentPage ?? q.page;
      const size = body.data.pageSize ?? LIMITS.searchPageSize;
      const total = typeof body.data.totalCount === "number" ? body.data.totalCount : null;
      return { items, page, hasNext: total != null ? page * size < total : (body.data.items?.length ?? 0) >= size, total };
    },
  };
}
