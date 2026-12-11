"use client";
import { THEME_IDS, THEMES, type ThemeId } from "@/config/themes";

export function ThemePicker({ value, onChange }: { value: ThemeId; onChange: (t: ThemeId) => void }) {
  return (
    <fieldset className="flex flex-wrap gap-2" data-testid="theme-picker">
      <legend className="mb-2 text-sm font-bold">결산 이미지 디자인</legend>
      {THEME_IDS.map((id) => {
        const t = THEMES[id];
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={`btn border bg-white ${active ? "border-primary ring-2 ring-primary" : "border-line"}`}
          >
            <span aria-hidden className="inline-block size-3.5 rounded-full border border-black/10" style={{ background: t.bg }} />
            {t.name}
          </button>
        );
      })}
    </fieldset>
  );
}
