import { categoryLabel, type CategoryId } from "@/config/categories";
import { THEMES, type Theme } from "@/config/themes";
import { SITE } from "@/config/site";
import type { CardItem, CardModel } from "./model";
import { ellipsize, fitText } from "./text";

// 캔버스 규격 (SRD §9 제안값)
export const CANVAS = {
  size: 1080,
  margin: 36,
  gridTop: 144,
  gap: 12,
  cellW: 328,
  cellH: 280,
  pad: 12,
  coverMaxW: 118,
  coverMaxH: 152,
} as const;

const SANS = `"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
const SERIF = `"Noto Serif KR", "Nanum Myeongjo", "AppleMyungjo", serif`;
const font = (w: number, size: number, family = SANS) => `${w} ${size}px ${family}`;

export interface RenderResult {
  /** 표지 로딩 실패로 대체 표지를 사용한 칸 */
  fallbackCategories: CategoryId[];
}

type Img = CanvasImageSource & { width: number; height: number };

function loadImage(src: string, timeoutMs = 8000): Promise<Img | null> {
  return new Promise((resolve) => {
    const im = new Image();
    const t = setTimeout(() => resolve(null), timeoutMs);
    im.decoding = "async";
    im.onload = () => {
      clearTimeout(t);
      resolve(im.naturalWidth > 0 ? im : null);
    };
    im.onerror = () => {
      clearTimeout(t);
      resolve(null);
    };
    im.src = src;
  });
}

/** 한글 폰트 로딩 완료 후 그리기 (지연 시 시스템 폰트로 대체) */
async function ensureFonts(sample: string) {
  if (typeof document === "undefined" || !document.fonts) return;
  const text = sample.slice(0, 2000) || "가";
  const loads = [
    document.fonts.load(font(700, 20), text),
    document.fonts.load(font(400, 20), text),
    document.fonts.load(font(700, 40, SERIF), text),
  ];
  await Promise.race([Promise.allSettled(loads), new Promise((r) => setTimeout(r, 3000))]);
}

function hashColor(s: string): string {
  const palette = ["#5b6f8f", "#7a5c4f", "#4f7a6a", "#8a6b3f", "#6a5a85", "#3f6f7a", "#8a4f5c", "#5f6b45"];
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sparkle(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath();
  c.moveTo(x, y - r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.quadraticCurveTo(x, y, x, y + r);
  c.quadraticCurveTo(x, y, x - r, y);
  c.quadraticCurveTo(x, y, x, y - r);
  c.fill();
}

/** 장식은 칸·텍스트와 겹치지 않는 외곽 여백 영역에만 그린다 (자체 제작 도형) */
function drawDecor(c: CanvasRenderingContext2D, t: Theme) {
  const S = CANVAS.size;
  const r = rng(t.id === "forest" ? 7 : t.id === "paper" ? 11 : 23);
  const inBand = (x: number, y: number) =>
    x < CANVAS.margin - 6 || x > S - CANVAS.margin + 6 || y > 1008 + 8 && (x < 300 || x > 780) || (y < 136 && (x < 250 || x > 830));
  c.save();
  c.fillStyle = t.accent;
  if (t.id === "paper") {
    c.strokeStyle = t.accent;
    c.globalAlpha = 0.55;
    c.lineWidth = 2;
    c.strokeRect(12, 12, S - 24, S - 24);
    c.lineWidth = 1;
    c.strokeRect(19, 19, S - 38, S - 38);
    for (const [x, y] of [
      [12, 12],
      [S - 12, 12],
      [12, S - 12],
      [S - 12, S - 12],
    ]) {
      c.beginPath();
      c.moveTo(x, y - 7);
      c.lineTo(x + 7, y);
      c.lineTo(x, y + 7);
      c.lineTo(x - 7, y);
      c.closePath();
      c.fill();
    }
  }
  let placed = 0;
  for (let i = 0; i < 600 && placed < (t.id === "paper" ? 26 : 60); i++) {
    const x = r() * S;
    const y = r() * S;
    if (!inBand(x, y)) continue;
    placed++;
    const kind = r();
    c.globalAlpha = 0.35 + r() * 0.5;
    if (t.id === "paper") {
      c.beginPath();
      c.arc(x, y, 1.6 + r() * 1.6, 0, Math.PI * 2);
      c.fill();
    } else if (kind < 0.35) {
      sparkle(c, x, y, 5 + r() * 8);
    } else {
      c.beginPath();
      c.arc(x, y, 1.2 + r() * 2.2, 0, Math.PI * 2);
      c.fill();
    }
  }
  if (t.id === "night") {
    // 초승달
    c.globalAlpha = 0.9;
    c.beginPath();
    c.arc(990, 78, 26, 0, Math.PI * 2);
    c.fill();
    c.globalCompositeOperation = "destination-out";
    c.beginPath();
    c.arc(1002, 68, 24, 0, Math.PI * 2);
    c.fill();
    c.globalCompositeOperation = "source-over";
  }
  if (t.id === "forest") {
    // 별 장식 오너먼트 (좌상단·우상단)
    c.globalAlpha = 0.9;
    for (const [x, y] of [
      [92, 76],
      [988, 76],
    ]) {
      c.beginPath();
      for (let k = 0; k < 10; k++) {
        const ang = (Math.PI / 5) * k - Math.PI / 2;
        const rad = k % 2 === 0 ? 20 : 8;
        c.lineTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
      }
      c.closePath();
      c.fill();
    }
  }
  c.restore();
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawPlaceholderCover(c: CanvasRenderingContext2D, item: CardItem, x: number, y: number, w: number, h: number) {
  c.save();
  c.shadowColor = "rgba(0,0,0,.28)";
  c.shadowBlur = 8;
  c.shadowOffsetX = 2;
  c.shadowOffsetY = 3;
  c.fillStyle = hashColor(`${item.title}${item.author ?? ""}`);
  c.fillRect(x, y, w, h);
  c.restore();
  c.fillStyle = "rgba(255,255,255,.22)";
  c.fillRect(x + 6, y + 6, 2, h - 12);
  c.strokeStyle = "rgba(255,255,255,.35)";
  c.lineWidth = 1;
  c.strokeRect(x + 12, y + 10, w - 20, h - 20);
  c.fillStyle = "#ffffff";
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  const fit = fitText(item.title ?? "", w - 30, 4, [16, 14, 13, 12], (s) => {
    c.font = font(700, s);
    return (t: string) => c.measureText(t).width;
  });
  c.font = font(700, fit.size);
  const lh = fit.size + 4;
  const startY = y + h / 2 - ((fit.lines.length - 1) * lh) / 2 + fit.size / 3 - 8;
  fit.lines.forEach((l, i) => c.fillText(l, x + w / 2 + 2, startY + i * lh));
  if (item.author) {
    c.font = font(400, 10);
    c.globalAlpha = 0.85;
    c.fillText(ellipsize(item.author, w - 30, (t) => c.measureText(t).width), x + w / 2 + 2, y + h - 18);
    c.globalAlpha = 1;
  }
}

function drawCell(c: CanvasRenderingContext2D, t: Theme, item: CardItem, img: Img | null, x: number, y: number) {
  const { cellW: w, cellH: h, pad } = CANVAS;
  c.fillStyle = t.cell;
  roundRect(c, x, y, w, h, 10);
  c.fill();
  if (t.id === "paper") {
    c.strokeStyle = "rgba(148,106,64,.35)";
    c.lineWidth = 1.5;
    roundRect(c, x + 0.75, y + 0.75, w - 1.5, h - 1.5, 10);
    c.stroke();
  }
  const cx = x + w / 2;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";

  // 질문 (1~2줄)
  const q = fitText(categoryLabel(item.categoryId), w - pad * 2, 2, [22, 20, 18], (s) => {
    c.font = font(700, s);
    return (txt: string) => c.measureText(txt).width;
  });
  c.font = font(700, q.size);
  c.fillStyle = t.accent;
  const qTop = q.lines.length > 1 ? y + 28 : y + 36;
  q.lines.forEach((l, i) => c.fillText(l, cx, qTop + i * (q.size + 3)));
  const contentTop = q.lines.length > 1 ? y + 60 : y + 50;

  if (item.status === "selected" || item.status === "manual") {
    const maxW = CANVAS.coverMaxW;
    const maxH = q.lines.length > 1 ? CANVAS.coverMaxH - 10 : CANVAS.coverMaxH;
    if (img) {
      const a = Math.min(maxW / img.width, maxH / img.height);
      const iw = img.width * a;
      const ih = img.height * a;
      const ix = cx - iw / 2;
      const iy = contentTop + (maxH - ih) / 2;
      c.save();
      c.shadowColor = "rgba(0,0,0,.3)";
      c.shadowBlur = 8;
      c.shadowOffsetX = 2;
      c.shadowOffsetY = 3;
      c.fillStyle = "#fff";
      c.fillRect(ix, iy, iw, ih);
      c.restore();
      c.drawImage(img, ix, iy, iw, ih);
    } else {
      const pw = Math.min(maxW - 6, Math.round(maxH * 0.7));
      drawPlaceholderCover(c, item, cx - pw / 2, contentTop, pw, maxH);
    }
    const textTop = contentTop + maxH + 22;
    const title = fitText(item.title ?? "", w - pad * 2 - 4, 2, [20, 18, 17], (s) => {
      c.font = font(700, s);
      return (txt: string) => c.measureText(txt).width;
    });
    c.font = font(700, title.size);
    c.fillStyle = t.text;
    title.lines.forEach((l, i) => c.fillText(l, cx, textTop + i * (title.size + 4)));
    if (item.author) {
      c.font = font(400, 15);
      c.globalAlpha = 0.8;
      const ay = Math.min(y + h - 12, textTop + title.lines.length * (title.size + 4) + 1);
      c.fillText(ellipsize(item.author, w - pad * 2 - 4, (txt) => c.measureText(txt).width), cx, ay);
      c.globalAlpha = 1;
    }
  } else if (item.status === "skipped") {
    c.font = font(700, 24);
    c.fillStyle = t.text;
    c.globalAlpha = 0.9;
    c.fillText("해당 없음", cx, y + h / 2 + 18);
    c.strokeStyle = t.accent;
    c.globalAlpha = 0.6;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(cx - 18, y + h / 2 + 36);
    c.lineTo(cx + 18, y + h / 2 + 36);
    c.stroke();
    c.globalAlpha = 1;
  } else {
    // 빈 칸: 예시 도서를 넣지 않고 빈 책 자리만 표시
    c.save();
    c.strokeStyle = t.text;
    c.globalAlpha = 0.28;
    c.setLineDash([6, 6]);
    c.lineWidth = 2;
    c.strokeRect(cx - 44, contentTop + 14, 88, 122);
    c.restore();
    c.font = font(400, 16);
    c.fillStyle = t.text;
    c.globalAlpha = 0.5;
    c.fillText("비어 있는 칸", cx, contentTop + 178);
    c.globalAlpha = 1;
  }
}

/** 동기 그리기 — ctx 는 1080 좌표계 */
export function drawCard(c: CanvasRenderingContext2D, model: CardModel, images: (Img | null)[]) {
  const t = THEMES[model.theme] ?? THEMES.forest;
  const S = CANVAS.size;
  c.fillStyle = t.bg;
  c.fillRect(0, 0, S, S);
  drawDecor(c, t);

  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillStyle = t.accent;
  c.font = font(700, 19);
  const eyebrow = `${model.year}  ·  ${SITE.englishName}`;
  if ("letterSpacing" in c) (c as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "4px";
  c.fillText(eyebrow, S / 2, 64);
  if ("letterSpacing" in c) (c as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";

  const nick = model.nickname.trim();
  const headline = nick ? `${nick}의 책장` : SITE.name;
  c.fillStyle = t.text;
  c.font = font(700, 42, SERIF);
  c.fillText(ellipsize(headline, 700, (x) => c.measureText(x).width), S / 2, 118);

  model.items.forEach((item, i) => {
    const x = CANVAS.margin + (i % 3) * (CANVAS.cellW + CANVAS.gap);
    const y = CANVAS.gridTop + Math.floor(i / 3) * (CANVAS.cellH + CANVAS.gap);
    drawCell(c, t, item, images[i] ?? null, x, y);
  });

  c.fillStyle = t.accent;
  c.font = font(700, 21);
  c.fillText(`${model.year}년, 책으로 남기다.`, S / 2, 1052);
}

const generations = new WeakMap<HTMLCanvasElement, number>();

/**
 * 폰트·이미지 로딩 완료 후 그린다. 같은 캔버스에 새 요청이 오면 이전 요청 결과는 버린다.
 * scale: 썸네일 등 작은 해상도 출력용 (레이아웃 좌표는 동일)
 */
export async function renderCard(canvas: HTMLCanvasElement, model: CardModel, opts: { scale?: number } = {}): Promise<RenderResult | null> {
  const gen = (generations.get(canvas) ?? 0) + 1;
  generations.set(canvas, gen);
  const sample = [model.nickname, ...model.items.flatMap((i) => [i.title ?? "", i.author ?? "", categoryLabel(i.categoryId)])].join("");
  await ensureFonts(`${sample}해당 없음비어 있는 칸책장년으로남기다${SITE.name}`);
  const imgs = await Promise.all(model.items.map((i) => (i.coverSrc ? loadImage(i.coverSrc) : Promise.resolve(null))));
  if (generations.get(canvas) !== gen) return null;
  const scale = opts.scale ?? 1;
  const px = Math.round(CANVAS.size * scale);
  if (canvas.width !== px) canvas.width = px;
  if (canvas.height !== px) canvas.height = px;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("canvas context unavailable");
  c.setTransform(scale, 0, 0, scale, 0, 0);
  drawCard(c, model, imgs);
  return {
    fallbackCategories: model.items.flatMap((it, i) => (it.coverSrc && !imgs[i] ? [it.categoryId] : [])),
  };
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b && b.type === "image/png" ? resolve(b) : reject(new Error("PNG 생성 실패"))), "image/png"),
  );
}
