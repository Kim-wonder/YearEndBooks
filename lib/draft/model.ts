import { CATEGORY_IDS } from "@/config/categories";
import { DEFAULT_THEME, isThemeId, type ThemeId } from "@/config/themes";
import type { Draft, DraftItem, SelectedBook } from "@/types";
import { normalizeNickname } from "@/lib/validation/nickname";

export const DRAFT_SCHEMA_VERSION = 1 as const;

export function emptyItems(): DraftItem[] {
  return CATEGORY_IDS.map(() => ({ status: "empty" }) as DraftItem);
}

export function createDraft(year: number, ownerUid: string | null = null): Draft {
  return {
    schemaVersion: DRAFT_SCHEMA_VERSION,
    year,
    ownerUid,
    nickname: "",
    theme: DEFAULT_THEME,
    items: emptyItems(),
    reviewId: null,
    serverRevision: null,
    localRevision: 0,
    publishedLocalRevision: null,
    publishedAt: null,
    updatedAt: new Date().toISOString(),
  };
}

/** 진행률: (selected + manual + skipped) / 9 */
export function progressOf(items: DraftItem[]) {
  const handled = items.filter((i) => i.status !== "empty").length;
  const books = items.filter((i) => i.status === "selected" || i.status === "manual").length;
  return { handled, books, total: 9, percent: Math.round((handled / 9) * 100) };
}

function touch(d: Draft, patch: Partial<Draft>): Draft {
  return { ...d, ...patch, localRevision: d.localRevision + 1, updatedAt: new Date().toISOString() };
}

export function setNickname(d: Draft, nickname: string): Draft {
  return touch(d, { nickname: nickname.slice(0, 40) });
}

export function setTheme(d: Draft, theme: ThemeId): Draft {
  if (!isThemeId(theme)) return d;
  return touch(d, { theme });
}

/** 대상 칸만 교체한다. 다른 칸은 그대로 유지 (F-003, F-005) */
export function setItem(d: Draft, index: number, item: DraftItem): Draft {
  if (index < 0 || index > 8) return d;
  const items = d.items.slice();
  items[index] = item;
  return touch(d, { items });
}

export function selectBook(d: Draft, index: number, book: SelectedBook): Draft {
  return setItem(d, index, { status: "selected", book });
}

export function skipItem(d: Draft, index: number): Draft {
  return setItem(d, index, { status: "skipped" });
}

export function clearItem(d: Draft, index: number): Draft {
  return setItem(d, index, { status: "empty" });
}

export function manualItem(
  d: Draft,
  index: number,
  data: { title: string; author: string | null; localImageId: string | null },
): Draft {
  const prev = d.items[index];
  // 같은 로컬 이미지면 기존 업로드 자산을 재사용
  const keepAsset =
    prev?.status === "manual" && prev.coverAssetId && prev.uploadedFrom && prev.uploadedFrom === data.localImageId;
  return setItem(d, index, {
    status: "manual",
    title: data.title,
    author: data.author,
    localImageId: data.localImageId,
    coverAssetId: keepAsset ? prev.coverAssetId : null,
    uploadedFrom: keepAsset ? prev.uploadedFrom : null,
  });
}

/** 해당 이미지를 다른 칸이 참조하는지 확인 (중복 참조 이미지를 전역 삭제하지 않기 위함) */
export function isLocalImageReferenced(items: DraftItem[], imageId: string): boolean {
  return items.some((i) => i.status === "manual" && i.localImageId === imageId);
}

export function isDirtySincePublish(d: Draft): boolean {
  return d.publishedLocalRevision !== null && d.publishedLocalRevision !== d.localRevision;
}

/** 로컬 저장소에서 읽은 값을 검증한다. 손상된 데이터는 null 로 안전하게 무시 (F-007) */
export function parseDraft(raw: unknown): Draft | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.schemaVersion !== DRAFT_SCHEMA_VERSION) return null;
  if (typeof r.year !== "number") return null;
  if (!Array.isArray(r.items) || r.items.length !== 9) return null;
  const items: DraftItem[] = [];
  for (const it of r.items) {
    const parsed = parseItem(it);
    if (!parsed) return null;
    items.push(parsed);
  }
  return {
    schemaVersion: DRAFT_SCHEMA_VERSION,
    year: r.year,
    ownerUid: typeof r.ownerUid === "string" ? r.ownerUid : null,
    nickname: typeof r.nickname === "string" ? r.nickname.slice(0, 40) : "",
    theme: isThemeId(r.theme) ? r.theme : DEFAULT_THEME,
    items,
    reviewId: typeof r.reviewId === "string" ? r.reviewId : null,
    serverRevision: typeof r.serverRevision === "number" ? r.serverRevision : null,
    localRevision: typeof r.localRevision === "number" ? r.localRevision : 0,
    publishedLocalRevision: typeof r.publishedLocalRevision === "number" ? r.publishedLocalRevision : null,
    publishedAt: typeof r.publishedAt === "string" ? r.publishedAt : null,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date(0).toISOString(),
  };
}

function str(v: unknown, max = 500): string | null {
  return typeof v === "string" && v.length <= max ? v : null;
}

function parseItem(it: unknown): DraftItem | null {
  if (!it || typeof it !== "object") return null;
  const o = it as Record<string, unknown>;
  switch (o.status) {
    case "empty":
      return { status: "empty" };
    case "skipped":
      return { status: "skipped" };
    case "manual": {
      const title = str(o.title, 150);
      if (!title) return null;
      return {
        status: "manual",
        title,
        author: str(o.author, 100),
        localImageId: str(o.localImageId, 80),
        coverAssetId: str(o.coverAssetId, 80),
        uploadedFrom: str(o.uploadedFrom, 80),
      };
    }
    case "selected": {
      const b = o.book as Record<string, unknown> | undefined;
      if (!b || typeof b.title !== "string" || typeof b.source !== "string") return null;
      const policy = b.coverPolicy === "full" || b.coverPolicy === "display" ? b.coverPolicy : "none";
      return {
        status: "selected",
        book: {
          bookId: str(b.bookId, 80),
          source: b.source,
          sourceBookId: str(b.sourceBookId, 100),
          isbn: str(b.isbn, 20),
          title: b.title.slice(0, 300),
          author: str(b.author, 300),
          publisher: str(b.publisher, 200),
          publishDate: str(b.publishDate, 40),
          coverUrl: str(b.coverUrl, 1000),
          link: str(b.link, 1000),
          coverPolicy: policy,
          token: typeof b.token === "string" ? b.token : "",
        },
      };
    }
    default:
      return null;
  }
}

/** 이미지 저장·공개 기본 정책: 닉네임 + 실제 도서 1권 이상 (SRD §3) */
export function validateForExport(d: Draft): { ok: true } | { ok: false; reason: "nickname" | "books" } {
  const nick = normalizeNickname(d.nickname);
  if (!nick.ok) return { ok: false, reason: "nickname" };
  if (progressOf(d.items).books < 1) return { ok: false, reason: "books" };
  return { ok: true };
}
