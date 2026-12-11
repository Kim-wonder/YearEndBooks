import { describe, expect, it } from "vitest";
import { ellipsize, fitText, wrapText } from "@/lib/canvas/text";

// 글자당 10px 고정폭 측정 (캔버스 없이 줄바꿈 로직 검증)
const m = (s: string) => Array.from(s).length * 10;

describe("F-008 긴 제목 처리 (TC11)", () => {
  it("단어 단위 줄바꿈", () => {
    expect(wrapText("어서 오세요 휴남동 서점입니다", 100, 3, m)).toEqual({ lines: ["어서 오세요 휴남동", "서점입니다"], truncated: false });
  });
  it("공백 없는 긴 단어는 글자 단위 분할", () => {
    const r = wrapText("가나다라마바사아자차카타", 50, 3, m);
    expect(r.lines).toEqual(["가나다라마", "바사아자차", "카타"]);
  });
  it("최대 줄 수 초과 시 마지막 줄 말줄임, 폭 초과 없음", () => {
    const r = wrapText("아주 아주 아주 아주 아주 긴 제목의 책 이름입니다", 60, 2, m);
    expect(r.truncated).toBe(true);
    expect(r.lines).toHaveLength(2);
    expect(r.lines[1].endsWith("…")).toBe(true);
    for (const l of r.lines) expect(m(l)).toBeLessThanOrEqual(60);
  });
  it("ellipsize 는 폭 안에 들어가면 원문 유지", () => {
    expect(ellipsize("짧음", 100, m)).toBe("짧음");
    expect(m(ellipsize("매우매우매우긴저자이름", 50, m))).toBeLessThanOrEqual(50);
  });
  it("fitText 는 잘림 없이 들어가는 가장 큰 크기를 고른다", () => {
    const measureAt = (size: number) => (s: string) => Array.from(s).length * size;
    const r = fitText("가나다라마바사아자차카타", 100, 2, [20, 16, 12], measureAt);
    expect(r.size).toBe(16); // 20px: 5자/줄 → 2줄 초과, 16px: 6자/줄 → 2줄
    expect(r.truncated).toBe(false);
  });
  it("이모지·결합 문자를 깨뜨리지 않음", () => {
    const r = wrapText("👨‍👩‍👧책👨‍👩‍👧책", 20, 5, m);
    expect(r.lines.join("")).toBe("👨‍👩‍👧책👨‍👩‍👧책");
  });
});
