import "server-only";
import { activeProvider, allowedCoverHosts, serverEnv, type ProviderId } from "@/lib/server/env";
import { yes24Provider } from "./yes24";
import { nlProvider } from "./nl";
import { demoProvider } from "./demo";
import type { BookProvider, RawBook } from "./types";
import type { CoverPolicy, StandardBook } from "@/types";
import { signBook } from "./sign";

export function getProvider(id: ProviderId = activeProvider()): BookProvider | null {
  const e = serverEnv();
  switch (id) {
    case "yes24":
      return e.yes24Key ? yes24Provider(e.yes24Key, allowedCoverHosts("yes24"), e.yes24Category) : null;
    case "nl":
      return e.nlKey ? nlProvider(e.nlKey, allowedCoverHosts("nl")) : null;
    case "demo":
      return demoProvider;
    default:
      return null;
  }
}

/** 표지 정책 적용 + 서명 → 클라이언트에 내려보낼 표준 도서 객체 */
export function toStandard(b: RawBook, policy: CoverPolicy, secret: string): StandardBook {
  const applied: RawBook = { ...b, coverUrl: policy === "none" ? null : b.coverUrl };
  const effective: CoverPolicy = applied.coverUrl ? policy : "none";
  return { ...applied, coverPolicy: effective, token: signBook(applied, effective, secret) };
}
