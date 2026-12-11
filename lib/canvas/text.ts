export type Measure = (s: string) => number;

function graphemes(s: string): string[] {
  try {
    const seg = new Intl.Segmenter("ko", { granularity: "grapheme" });
    return Array.from(seg.segment(s), (x) => x.segment);
  } catch {
    return Array.from(s);
  }
}

/** 단어 단위 줄바꿈, 긴 단어는 글자 단위로 분할. maxLines 초과 시 마지막 줄 말줄임 */
export function wrapText(text: string, maxWidth: number, maxLines: number, measure: Measure): { lines: string[]; truncated: boolean } {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  const push = (l: string) => lines.push(l);
  for (const w of words) {
    const candidate = cur ? `${cur} ${w}` : w;
    if (measure(candidate) <= maxWidth) {
      cur = candidate;
      continue;
    }
    if (cur) {
      push(cur);
      cur = "";
    }
    if (measure(w) <= maxWidth) {
      cur = w;
      continue;
    }
    // 단어 자체가 너무 길면 글자 단위로 분할
    let piece = "";
    for (const g of graphemes(w)) {
      if (measure(piece + g) > maxWidth && piece) {
        push(piece);
        piece = g;
      } else piece += g;
    }
    cur = piece;
  }
  if (cur) push(cur);
  if (lines.length <= maxLines) return { lines, truncated: false };
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = ellipsize(`${kept[maxLines - 1]} ${lines.slice(maxLines).join(" ")}`, maxWidth, measure);
  return { lines: kept, truncated: true };
}

export function ellipsize(text: string, maxWidth: number, measure: Measure): string {
  if (measure(text) <= maxWidth) return text;
  const gs = graphemes(text);
  while (gs.length && measure(gs.join("").trimEnd() + "…") > maxWidth) gs.pop();
  return gs.join("").trimEnd() + "…";
}

/** 큰 글자부터 시도해 잘림 없이 들어가는 크기를 찾는다. 없으면 가장 작은 크기 + 말줄임 */
export function fitText(
  text: string,
  maxWidth: number,
  maxLines: number,
  sizes: number[],
  measureAt: (size: number) => Measure,
): { lines: string[]; size: number; truncated: boolean } {
  for (const size of sizes) {
    const r = wrapText(text, maxWidth, maxLines, measureAt(size));
    if (!r.truncated) return { ...r, size };
  }
  const size = sizes[sizes.length - 1];
  return { ...wrapText(text, maxWidth, maxLines, measureAt(size)), size };
}
