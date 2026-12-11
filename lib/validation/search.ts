import { LIMITS } from "@/config/site";

export type SearchType = "auto" | "title" | "author" | "isbn";

/** 하이픈·공백 제거 후 ISBN-10/13 형식이면 숫자열 반환 */
export function normalizeIsbn(q: string): string | null {
  const s = q.replace(/[-\s]/g, "").toUpperCase();
  if (/^\d{13}$/.test(s) || /^\d{9}[\dX]$/.test(s)) return s;
  return null;
}

export type ParsedQuery =
  | { ok: true; q: string; type: SearchType; isbn: string | null; page: number }
  | { ok: false; message: string };

export function parseSearchQuery(params: URLSearchParams): ParsedQuery {
  const rawQ = (params.get("q") ?? "").normalize("NFC").trim();
  const q = rawQ.replace(/[\u0000-\u001f\u007f]/g, "");
  const typeRaw = params.get("type") ?? "auto";
  const type: SearchType = ["auto", "title", "author", "isbn"].includes(typeRaw) ? (typeRaw as SearchType) : "auto";
  const page = Math.max(1, Math.min(50, Number.parseInt(params.get("page") ?? "1", 10) || 1));
  if (q.length < LIMITS.searchMin) return { ok: false, message: "검색어를 입력해 주세요." };
  if (q.length > LIMITS.searchMax) return { ok: false, message: `검색어는 ${LIMITS.searchMax}자 이하로 입력해 주세요.` };
  const isbn = normalizeIsbn(q);
  if (type === "isbn" && !isbn) return { ok: false, message: "ISBN은 10자리 또는 13자리 숫자로 입력해 주세요." };
  return { ok: true, q, type: type === "auto" && isbn ? "isbn" : type, isbn, page };
}
