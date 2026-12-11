import { route, ok, HttpError, readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { requireUser, serviceClient } from "@/lib/server/supabase";
import { signingSecret } from "@/lib/server/env";
import { verifyBook } from "@/lib/books/sign";
import type { RawBook } from "@/lib/books/types";
import type { CoverPolicy } from "@/types";

export const runtime = "nodejs";

/**
 * 검색 결과 선택 → 서버가 서명을 검증하고 허용된 정보만 books 에 upsert 하여 bookId 반환.
 * 사용자가 보낸 coverUrl·제목 등은 서명이 일치할 때만 신뢰한다.
 */
export const POST = route("books.select", async (req) => {
  const { uid } = await requireUser(req);
  rateLimit("select", uid);
  const body = (await readJson(req)) as { book?: Record<string, unknown> };
  const b = body?.book ?? {};
  const s = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : null);
  const raw: RawBook = {
    source: s("source") ?? "",
    sourceBookId: s("sourceBookId"),
    isbn: s("isbn"),
    title: s("title") ?? "",
    author: s("author"),
    publisher: s("publisher"),
    publishDate: s("publishDate"),
    coverUrl: s("coverUrl"),
    link: s("link"),
  };
  const policy = (["none", "display", "full"].includes(String(b.coverPolicy)) ? b.coverPolicy : "none") as CoverPolicy;
  if (raw.source !== "yes24" && raw.source !== "nl")
    throw new HttpError(400, "VALIDATION_ERROR", "운영 환경에서는 실제 검색 결과만 등록할 수 있어요.");
  const secret = signingSecret();
  if (!secret || !verifyBook(raw, policy, String(b.token ?? ""), secret))
    throw new HttpError(400, "VALIDATION_ERROR", "도서 정보를 확인할 수 없어요. 다시 검색해 주세요.");

  const { data, error } = await serviceClient().rpc("upsert_book", {
    p_source: raw.source,
    p_source_book_id: raw.sourceBookId,
    p_isbn: raw.isbn,
    p_title: raw.title,
    p_author: raw.author,
    p_publisher: raw.publisher,
    p_publish_date: raw.publishDate,
    p_cover_url: policy === "none" ? null : raw.coverUrl,
    p_cover_policy: policy,
    p_link: raw.link,
  });
  if (error || !data) throw new HttpError(500, "INTERNAL_ERROR", "도서 등록 중 오류가 발생했어요.");
  return ok({ bookId: data as string });
});
