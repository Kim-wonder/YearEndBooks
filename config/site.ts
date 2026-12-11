// 연도·브랜드 문구는 설정에서 관리 (SRD §1, NFR-09)
const parsedYear = Number(process.env.NEXT_PUBLIC_WRAPPED_YEAR ?? "2026");

export const SITE = {
  name: "올해의 책장",
  englishName: "READING WRAPPED",
  year: Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100 ? parsedYear : 2026,
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "",
} as const;

export const LIMITS = {
  nicknameMax: 20,
  manualTitleMax: 150,
  manualAuthorMax: 100,
  uploadMaxBytes: 5 * 1024 * 1024,
  coverMaxEdge: 1200,
  searchMin: 1,
  searchMax: 100,
  searchPageSize: 20,
  galleryPageSize: 12,
} as const;
