import { ProviderError, type BookProvider, type RawBook } from "./types";
import { cleanIsbn, cleanText, safeHttpsUrl } from "./sanitize";
import { LIMITS } from "@/config/site";

/**
 * 국립중앙도서관 ISBN 서지정보 API 어댑터 (대안 공급자)
 * 문서: https://www.nl.go.kr/NL/contents/N31101030500.do (2026-12-04 확인)
 *  - GET https://www.nl.go.kr/seoji/SearchApi.do?cert_key=&result_style=json&page_no=&page_size=&title|author|isbn=
 *  - 응답 필드: TOTAL_COUNT, PAGE_NO, TITLE, AUTHOR, PUBLISHER, EA_ISBN, PUBLISH_PREDATE, TITLE_URL(표지)
 *  - JSON 최상위 래퍼 키는 공식 문서에 명시되지 않아 docs / DOCS / result 를 모두 허용한다.
 *  ※ 실제 키로 호출 검증하지 않았다. 연동 시 응답 구조를 반드시 확인할 것.
 */
export const NL_ENDPOINT = "https://www.nl.go.kr/seoji/SearchApi.do";

type NlDoc = Record<string, string | undefined>;

export function mapNlDoc(d: NlDoc, coverHosts: string[]): RawBook | null {
  const title = cleanText(d.TITLE, 300);
  if (!title) return null;
  const isbn = cleanIsbn(d.EA_ISBN) ?? cleanIsbn(d.SET_ISBN);
  return {
    source: "nl",
    sourceBookId: isbn ?? cleanText(d.CONTROL_NO, 40),
    isbn,
    title,
    author: cleanText(d.AUTHOR, 300),
    publisher: cleanText(d.PUBLISHER, 200),
    publishDate: cleanText(d.PUBLISH_PREDATE, 40),
    coverUrl: safeHttpsUrl(d.TITLE_URL, coverHosts),
    link: null,
  };
}

async function call(apiKey: string, field: "title" | "author" | "isbn", value: string, page: number, f: typeof fetch, signal?: AbortSignal) {
  const url = new URL(NL_ENDPOINT);
  url.searchParams.set("cert_key", apiKey);
  url.searchParams.set("result_style", "json");
  url.searchParams.set("page_no", String(page));
  url.searchParams.set("page_size", String(LIMITS.searchPageSize));
  url.searchParams.set(field, value);
  let res: Response;
  try {
    res = await f(url, { signal: signal ?? AbortSignal.timeout(6000), cache: "no-store", redirect: "error" });
  } catch {
    throw new ProviderError("PROVIDER_UNAVAILABLE", "도서 검색 서비스에 연결할 수 없어요.");
  }
  if (res.status === 429) throw new ProviderError("RATE_LIMITED", "도서 검색 호출 한도를 초과했어요.");
  if (!res.ok) throw new ProviderError("PROVIDER_UNAVAILABLE", "도서 검색 서비스가 응답하지 않아요.");
  let body: Record<string, unknown>;
  try {
    body = await res.json();
  } catch {
    throw new ProviderError("PROVIDER_UNAVAILABLE", "도서 검색 응답을 해석할 수 없어요.");
  }
  const errCode = String(body.ERR_CODE ?? body.errCode ?? "");
  if (errCode === "010" || errCode === "011") throw new ProviderError("PROVIDER_AUTH", "도서 검색 인증에 실패했어요.");
  if (errCode && errCode !== "000" && body.RESULT === "ERROR") throw new ProviderError("PROVIDER_UNAVAILABLE", "도서 검색 오류");
  const docs = (body.docs ?? body.DOCS ?? body.result ?? []) as NlDoc[];
  const total = Number(body.TOTAL_COUNT ?? body.totalCount ?? NaN);
  return { docs: Array.isArray(docs) ? docs : [], total: Number.isFinite(total) ? total : null };
}

export function nlProvider(apiKey: string, coverHosts: string[]): BookProvider {
  return {
    id: "nl",
    async search(q, { fetch: f = fetch, signal } = {}) {
      let field: "title" | "author" | "isbn" = q.type === "author" ? "author" : q.type === "isbn" ? "isbn" : "title";
      let r = await call(apiKey, field, field === "isbn" ? q.isbn! : q.q, q.page, f, signal);
      // 자동 모드에서 제목 결과가 없으면 저자로 재검색
      if (q.type === "auto" && r.docs.length === 0 && q.page === 1) {
        field = "author";
        r = await call(apiKey, "author", q.q, q.page, f, signal);
      }
      const items = r.docs.map((d) => mapNlDoc(d, coverHosts)).filter((b): b is RawBook => !!b);
      return {
        items,
        page: q.page,
        hasNext: r.total != null ? q.page * LIMITS.searchPageSize < r.total : r.docs.length >= LIMITS.searchPageSize,
        total: r.total,
      };
    },
  };
}
