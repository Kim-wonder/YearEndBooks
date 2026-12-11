import { isUuid } from "./http";

/** 서버 발급 불투명 커서: publishedAt + reviewId */
export function encodeCursor(publishedAt: string, reviewId: string): string {
  return Buffer.from(JSON.stringify([publishedAt, reviewId])).toString("base64url");
}

export function decodeCursor(c: string | null): { publishedAt: string; reviewId: string } | null {
  if (!c) return null;
  if (c.length > 200) return null;
  try {
    const [p, id] = JSON.parse(Buffer.from(c, "base64url").toString("utf8"));
    if (typeof p !== "string" || Number.isNaN(Date.parse(p)) || !isUuid(id)) return null;
    return { publishedAt: p, reviewId: id };
  } catch {
    return null;
  }
}
