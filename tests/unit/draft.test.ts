import { describe, expect, it } from "vitest";
import {
  clearItem,
  createDraft,
  isDirtySincePublish,
  manualItem,
  parseDraft,
  progressOf,
  selectBook,
  setTheme,
  skipItem,
  validateForExport,
  setNickname,
  isLocalImageReferenced,
} from "@/lib/draft/model";
import { draftToServerInput, serverReviewToDraft } from "@/lib/draft/server";
import { draftToCard, placeholderNoticeCategories, snapshotToCard } from "@/lib/canvas/model";
import type { SelectedBook } from "@/types";

const book = (title: string, extra: Partial<SelectedBook> = {}): SelectedBook => ({
  bookId: null,
  source: "yes24",
  sourceBookId: "1",
  isbn: null,
  title,
  author: "저자",
  publisher: null,
  publishDate: null,
  coverUrl: "https://image.yes24.com/x.jpg",
  link: null,
  coverPolicy: "display",
  token: "t",
  ...extra,
});

describe("F-003/F-005/F-006 항목 상태 전환 (TC05, TC08)", () => {
  it("선택한 칸만 갱신하고 다른 칸은 유지", () => {
    let d = createDraft(2026);
    d = selectBook(d, 0, book("데미안"));
    d = selectBook(d, 1, book("아몬드"));
    expect(d.items[0]).toMatchObject({ status: "selected", book: { title: "데미안" } });
    expect(d.items[1]).toMatchObject({ status: "selected", book: { title: "아몬드" } });
    expect(d.items.slice(2).every((i) => i.status === "empty")).toBe(true);
  });

  it("selected → manual → skipped → empty 전환 시 진행률 즉시 반영", () => {
    let d = createDraft(2026);
    d = selectBook(d, 4, book("페인트"));
    expect(progressOf(d.items)).toMatchObject({ handled: 1, books: 1 });
    d = manualItem(d, 4, { title: "직접 책", author: null, localImageId: null });
    expect(d.items[4]).toMatchObject({ status: "manual", title: "직접 책" });
    expect(progressOf(d.items)).toMatchObject({ handled: 1, books: 1 });
    d = skipItem(d, 4);
    expect(d.items[4]).toEqual({ status: "skipped" });
    expect(progressOf(d.items)).toMatchObject({ handled: 1, books: 0 });
    d = clearItem(d, 4);
    expect(d.items[4]).toEqual({ status: "empty" });
    expect(progressOf(d.items)).toMatchObject({ handled: 0, books: 0, percent: 0 });
  });

  it("동일 도서 여러 칸 중복 선택 허용", () => {
    let d = createDraft(2026);
    d = selectBook(d, 0, book("모순"));
    d = selectBook(d, 8, book("모순"));
    expect(progressOf(d.items).books).toBe(2);
  });

  it("직접 등록 이미지 재사용: 같은 로컬 이미지면 업로드 자산 유지, 바뀌면 초기화", () => {
    let d = createDraft(2026);
    d = manualItem(d, 2, { title: "a", author: null, localImageId: "img-1" });
    d = { ...d, items: d.items.map((it, i) => (i === 2 && it.status === "manual" ? { ...it, coverAssetId: "asset-1", uploadedFrom: "img-1" } : it)) };
    const same = manualItem(d, 2, { title: "b", author: "x", localImageId: "img-1" });
    expect(same.items[2]).toMatchObject({ coverAssetId: "asset-1" });
    const changed = manualItem(d, 2, { title: "b", author: "x", localImageId: "img-2" });
    expect(changed.items[2]).toMatchObject({ coverAssetId: null });
    expect(isLocalImageReferenced(changed.items, "img-1")).toBe(false);
  });

  it("테마 변경은 도서 데이터를 바꾸지 않음 (TC21)", () => {
    let d = selectBook(createDraft(2026), 0, book("데미안"));
    const before = JSON.stringify(d.items);
    d = setTheme(d, "night");
    d = setTheme(d, "paper");
    expect(d.theme).toBe("paper");
    expect(JSON.stringify(d.items)).toBe(before);
    // @ts-expect-error 잘못된 테마는 무시
    expect(setTheme(d, "rainbow").theme).toBe("paper");
  });

  it("저장·공개 조건: 닉네임 + 실제 도서 1권 이상", () => {
    let d = createDraft(2026);
    expect(validateForExport(d)).toEqual({ ok: false, reason: "nickname" });
    d = setNickname(d, "  겨울서재 ");
    expect(validateForExport(d)).toEqual({ ok: false, reason: "books" });
    d = skipItem(d, 0);
    expect(validateForExport(d)).toEqual({ ok: false, reason: "books" });
    d = selectBook(d, 1, book("x"));
    expect(validateForExport(d)).toEqual({ ok: true });
  });

  it("공개 후 변경 감지", () => {
    let d = setNickname(createDraft(2026), "a");
    d = { ...d, publishedLocalRevision: d.localRevision, publishedAt: "2026-12-04T00:00:00Z" };
    expect(isDirtySincePublish(d)).toBe(false);
    d = setTheme(d, "night");
    expect(isDirtySincePublish(d)).toBe(true);
  });
});

describe("F-007 초안 복구 검증", () => {
  it("정상 초안은 그대로 복원", () => {
    const d = selectBook(setTheme(createDraft(2026), "night"), 3, book("x"));
    const back = parseDraft(JSON.parse(JSON.stringify(d)));
    expect(back).toEqual(d);
  });
  it("손상된 데이터는 null 로 안전하게 무시", () => {
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft({ schemaVersion: 2 })).toBeNull();
    expect(parseDraft({ ...createDraft(2026), items: [] })).toBeNull();
    expect(parseDraft({ ...createDraft(2026), items: Array(9).fill({ status: "weird" }) })).toBeNull();
    expect(parseDraft({ ...createDraft(2026), items: Array(9).fill({ status: "manual", title: "" }) })).toBeNull();
  });
});

describe("렌더링 모델 (F-008)", () => {
  it("빈 칸에 예시 도서를 삽입하지 않음", () => {
    const m = draftToCard(createDraft(2026), { coverPolicy: "full", localImages: {} });
    expect(m.items.every((i) => i.status === "empty" && i.title === null && i.coverSrc === null)).toBe(true);
  });
  it("표지 정책: display 는 캔버스에 원격 표지를 합성하지 않고 대체표지 안내 대상", () => {
    const d = selectBook(createDraft(2026), 0, book("x", { coverPolicy: "display" }));
    expect(draftToCard(d, { coverPolicy: "display", localImages: {} }).items[0].coverSrc).toBeNull();
    expect(placeholderNoticeCategories(d, "display")).toEqual(["C01"]);
    const f = selectBook(createDraft(2026), 0, book("x", { coverPolicy: "full" }));
    expect(draftToCard(f, { coverPolicy: "full", localImages: {} }).items[0].coverSrc).toMatch(/^\/api\/covers\/proxy\?url=/);
    expect(placeholderNoticeCategories(f, "full")).toEqual([]);
  });
  it("직접 첨부 이미지는 로컬 URL 사용", () => {
    const d = manualItem(createDraft(2026), 5, { title: "t", author: null, localImageId: "img-9" });
    expect(draftToCard(d, { coverPolicy: "none", localImages: { "img-9": "blob:x" } }).items[5].coverSrc).toBe("blob:x");
  });
  it("스냅샷 → 카드 모델은 C01~C09 순서 유지", () => {
    const s = {
      schemaVersion: 1 as const,
      reviewId: "r",
      year: 2026,
      nickname: "n",
      theme: "forest" as const,
      bookCount: 1,
      publishedAt: "2026-12-04T00:00:00Z",
      items: [{ categoryId: "C09" as const, status: "manual" as const, title: "끝", author: null, publisher: null, isbn: null, source: null, link: null, cover: { type: "placeholder" as const } }],
    };
    const m = snapshotToCard(s);
    expect(m.items.map((i) => i.categoryId)).toEqual(["C01", "C02", "C03", "C04", "C05", "C06", "C07", "C08", "C09"]);
    expect(m.items[8].title).toBe("끝");
  });
});

describe("서버 초안 매핑", () => {
  it("draftToServerInput 은 9개 항목과 bookId/asset 만 전송 (coverUrl 등 클라이언트 값 미전송)", () => {
    let d = selectBook(createDraft(2026), 0, book("x", { bookId: "b-1" }));
    d = manualItem(d, 1, { title: "m", author: "a", localImageId: null });
    const body = draftToServerInput(setNickname(d, " 닉 "));
    expect(body.items).toHaveLength(9);
    expect(body.nickname).toBe("닉");
    expect(body.items[0]).toEqual({ categoryId: "C01", status: "selected", bookId: "b-1" });
    expect(JSON.stringify(body)).not.toContain("image.yes24.com");
  });
  it("serverReviewToDraft 는 공개 상태를 반영", () => {
    const d = serverReviewToDraft(
      {
        reviewId: "r1",
        year: 2026,
        theme: "paper",
        revision: 3,
        nickname: "n",
        isPublic: true,
        publishedAt: "2026-12-04T00:00:00Z",
        publishedRevision: 3,
        items: [{ categoryId: "C02", status: "skipped", bookId: null, book: null, title: null, author: null, coverAssetId: null }],
      },
      "uid",
    );
    expect(d.ownerUid).toBe("uid");
    expect(d.serverRevision).toBe(3);
    expect(d.items[1]).toEqual({ status: "skipped" });
    expect(isDirtySincePublish(d)).toBe(false);
  });
});
