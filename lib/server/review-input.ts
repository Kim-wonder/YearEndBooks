import { CATEGORY_IDS } from "@/config/categories";
import { isThemeId, type ThemeId } from "@/config/themes";
import { LIMITS, SITE } from "@/config/site";
import { HttpError, isUuid } from "./http";

export interface DraftItemInput {
  categoryId: string;
  status: "empty" | "selected" | "manual" | "skipped";
  bookId?: string;
  title?: string;
  author?: string | null;
  coverAssetId?: string | null;
}

export interface DraftInput {
  year: number;
  nickname: string;
  theme: ThemeId;
  revision: number | null;
  items: DraftItemInput[];
}

const bad = (m: string) => new HttpError(400, "VALIDATION_ERROR", m);
const CTRL = /[\u0000-\u001f\u007f]/;

/** PUT /api/me/review 입력 검증 — DB RPC 에서도 한 번 더 검증한다 */
export function parseDraftInput(body: unknown): DraftInput {
  if (!body || typeof body !== "object") throw bad("요청 형식이 올바르지 않아요.");
  const b = body as Record<string, unknown>;
  const year = Number(b.year);
  if (year !== SITE.year) throw bad("지원하지 않는 연도예요.");
  if (!isThemeId(b.theme)) throw bad("테마 값이 올바르지 않아요.");
  const nickname = typeof b.nickname === "string" ? b.nickname.normalize("NFC").trim() : "";
  if (Array.from(nickname).length > LIMITS.nicknameMax || /[<>]/.test(nickname) || CTRL.test(nickname))
    throw bad("닉네임을 확인해 주세요.");
  const revision = b.revision == null ? null : Number(b.revision);
  if (revision !== null && (!Number.isInteger(revision) || revision < 1)) throw bad("revision 값이 올바르지 않아요.");
  if (!Array.isArray(b.items) || b.items.length !== 9) throw bad("9개 항목이 필요해요.");
  const items: DraftItemInput[] = b.items.map((raw, i) => {
    const it = (raw ?? {}) as Record<string, unknown>;
    if (it.categoryId !== CATEGORY_IDS[i]) throw bad("질문 ID 가 올바르지 않아요.");
    switch (it.status) {
      case "empty":
      case "skipped":
        return { categoryId: CATEGORY_IDS[i], status: it.status };
      case "selected":
        if (!isUuid(it.bookId)) throw bad("도서 정보가 올바르지 않아요.");
        return { categoryId: CATEGORY_IDS[i], status: "selected", bookId: it.bookId };
      case "manual": {
        const title = typeof it.title === "string" ? it.title.normalize("NFC").trim() : "";
        const author = typeof it.author === "string" ? it.author.normalize("NFC").trim() : "";
        if (!title || title.length > LIMITS.manualTitleMax || CTRL.test(title)) throw bad("책 제목을 확인해 주세요.");
        if (author.length > LIMITS.manualAuthorMax || CTRL.test(author)) throw bad("저자를 확인해 주세요.");
        if (it.coverAssetId != null && !isUuid(it.coverAssetId)) throw bad("표지 정보가 올바르지 않아요.");
        return {
          categoryId: CATEGORY_IDS[i],
          status: "manual",
          title,
          author: author || null,
          coverAssetId: (it.coverAssetId as string | null) ?? null,
        };
      }
      default:
        throw bad("항목 상태가 올바르지 않아요.");
    }
  });
  return { year, nickname, theme: b.theme, revision, items };
}
