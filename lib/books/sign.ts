import { createHmac, timingSafeEqual } from "node:crypto";
import type { RawBook } from "./types";
import type { CoverPolicy } from "@/types";

/** 검색 결과가 서버 어댑터에서 나온 값인지 증명하는 HMAC (사용자 입력 coverUrl 등을 신뢰하지 않기 위함) */
export function canonical(b: RawBook, policy: CoverPolicy): string {
  return JSON.stringify([
    b.source,
    b.sourceBookId,
    b.isbn,
    b.title,
    b.author,
    b.publisher,
    b.publishDate,
    b.coverUrl,
    b.link,
    policy,
  ]);
}

export function signBook(b: RawBook, policy: CoverPolicy, secret: string): string {
  return createHmac("sha256", secret).update(canonical(b, policy)).digest("base64url");
}

export function verifyBook(b: RawBook, policy: CoverPolicy, token: string, secret: string): boolean {
  if (typeof token !== "string" || token.length > 100) return false;
  const expected = Buffer.from(signBook(b, policy, secret));
  const got = Buffer.from(token);
  return expected.length === got.length && timingSafeEqual(expected, got);
}
