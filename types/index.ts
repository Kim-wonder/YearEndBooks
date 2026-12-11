import type { CategoryId } from "@/config/categories";
import type { ThemeId } from "@/config/themes";

export type ItemStatus = "empty" | "selected" | "manual" | "skipped";

/** none: 표지 표시 불가, display: 화면 표시만 허용, full: 이미지 합성·공개 카드까지 허용 */
export type CoverPolicy = "none" | "display" | "full";

/** 서버 검색 어댑터가 반환하는 표준 도서 객체 */
export interface StandardBook {
  source: string;
  sourceBookId: string | null;
  isbn: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  publishDate: string | null;
  coverUrl: string | null;
  link: string | null;
  coverPolicy: CoverPolicy;
  /** 서버가 서명한 값. 선택 시 서버가 위·변조 여부를 검증한다. */
  token: string;
}

export interface SelectedBook extends StandardBook {
  /** 운영 모드에서 서버 books 테이블에 등록된 ID (등록 전이면 null) */
  bookId: string | null;
}

export type DraftItem =
  | { status: "empty" }
  | { status: "skipped" }
  | { status: "selected"; book: SelectedBook }
  | {
      status: "manual";
      title: string;
      author: string | null;
      /** IndexedDB 에 저장된 로컬 표지 키 */
      localImageId: string | null;
      /** Supabase Storage 에 업로드된 자산 ID */
      coverAssetId: string | null;
      /** coverAssetId 가 어떤 localImageId 로부터 업로드되었는지 */
      uploadedFrom: string | null;
    };

export interface Draft {
  schemaVersion: 1;
  year: number;
  ownerUid: string | null;
  nickname: string;
  theme: ThemeId;
  items: DraftItem[];
  reviewId: string | null;
  serverRevision: number | null;
  /** 로컬 변경 카운터 — 다중 탭 충돌 확인용 */
  localRevision: number;
  /** 마지막으로 공개한 시점의 localRevision */
  publishedLocalRevision: number | null;
  /** 이 기기에서 확인한 공개 시각 (공개 중이 아니면 null) */
  publishedAt: string | null;
  updatedAt: string;
}

export type SnapshotCover =
  | { type: "remote"; url: string }
  | { type: "asset"; url?: string }
  | { type: "placeholder" };

export interface SnapshotItem {
  categoryId: CategoryId;
  status: ItemStatus;
  title: string | null;
  author: string | null;
  publisher: string | null;
  isbn: string | null;
  source: string | null;
  link: string | null;
  cover: SnapshotCover;
}

export interface PublicSnapshot {
  schemaVersion: 1;
  reviewId: string;
  year: number;
  nickname: string;
  theme: ThemeId;
  bookCount: number;
  publishedAt: string;
  items: SnapshotItem[];
}

export interface ApiErrorBody {
  error: { code: string; message: string; requestId?: string };
}

export type AppMode = "supabase" | "demo";

export interface PublicConfig {
  mode: AppMode;
  bookProvider: "yes24" | "nl" | "demo" | "none";
  bookProviderLabel: string | null;
  coverPolicy: CoverPolicy;
  year: number;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
}
