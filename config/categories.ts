// 결산 질문 C01~C09 — 표시 순서와 키는 고정 (SRD §3)
export const CATEGORY_IDS = ["C01", "C02", "C03", "C04", "C05", "C06", "C07", "C08", "C09"] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export const CATEGORIES: ReadonlyArray<{ id: CategoryId; label: string }> = [
  { id: "C01", label: "나만 알기 아까운 책" },
  { id: "C02", label: "내년을 위해 아껴둔 책" },
  { id: "C03", label: "선물하고 싶은 책" },
  { id: "C04", label: "하루 만에 다 읽은 책" },
  { id: "C05", label: "올해의 문장이 수록된 책" },
  { id: "C06", label: "여행지에서 읽은 책" },
  { id: "C07", label: "우연히 읽은 책" },
  { id: "C08", label: "표지가 마음에 드는 책" },
  { id: "C09", label: "가장 좋았던 올해의 책" },
];

export function categoryLabel(id: string): string {
  return CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

export function isCategoryId(v: unknown): v is CategoryId {
  return typeof v === "string" && (CATEGORY_IDS as readonly string[]).includes(v);
}
