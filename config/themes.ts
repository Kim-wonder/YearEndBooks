// F-013 테마 — 색상은 SRD §9 표 기준
export const THEME_IDS = ["forest", "paper", "night"] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export interface Theme {
  id: ThemeId;
  name: string;
  bg: string;
  cell: string;
  accent: string;
  text: string;
}

export const THEMES: Record<ThemeId, Theme> = {
  forest: { id: "forest", name: "크리스마스", bg: "#174B39", cell: "#103728", accent: "#E4BF69", text: "#F4E9CF" },
  paper: { id: "paper", name: "빈티지", bg: "#E7D9BC", cell: "#F8F1E3", accent: "#946A40", text: "#4C3A2C" },
  night: { id: "night", name: "미드나잇", bg: "#202D49", cell: "#152139", accent: "#BECBEE", text: "#E4E7F2" },
};

export const DEFAULT_THEME: ThemeId = "forest";

export function isThemeId(v: unknown): v is ThemeId {
  return typeof v === "string" && (THEME_IDS as readonly string[]).includes(v);
}
