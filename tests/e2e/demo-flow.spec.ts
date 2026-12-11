import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import zlib from "node:zlib";

// 테스트용 PNG 생성 (60x80 단색)
function makePng(w: number, h: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([200, 60 + y, 90], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function fresh(page: Page) {
  await page.goto("/");
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise((r) => {
      const req = indexedDB.deleteDatabase("reading-wrapped");
      req.onsuccess = req.onerror = req.onblocked = () => r(null);
    });
  });
}

async function searchAndPick(page: Page, slot: number, q: string, title: string) {
  await page.getByTestId(`slot-${slot}`).click();
  await page.locator("#book-search-q").fill(q);
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await page.getByRole("button", { name: `${title} 선택` }).click();
  await expect(page.getByTestId("search-modal")).not.toBeVisible();
}


test.beforeEach(async ({ page }) => {
  await fresh(page);
});

test("TC05/TC08 작성: 검색 선택·직접 등록·해당 없음·삭제 상태 전환과 진행률", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("demo-banner")).toContainText("다른 기기와 공유되지 않음");
  await page.getByTestId("cta-write").click();
  await page.getByTestId("nickname").fill("겨울서재");
  await searchAndPick(page, 0, "데미안", "데미안");
  await searchAndPick(page, 1, "아몬드", "아몬드");
  await expect(page.getByTestId("slot-0")).toContainText("데미안");
  await expect(page.getByTestId("slot-1")).toContainText("아몬드");

  // C05: selected → manual → skipped → empty
  await searchAndPick(page, 4, "페인트", "페인트");
  await expect(page.getByTestId("progress-text")).toHaveText("3 / 9 처리 · 등록 도서 3권");
  await page.getByTestId("slot-4").click();
  await page.getByRole("button", { name: "직접 등록", exact: true }).click();
  await page.getByLabel("책 제목").fill("직접 입력한 책");
  await page.getByTestId("manual-modal").getByRole("button", { name: "직접 등록" }).click();
  await expect(page.getByTestId("slot-4")).toHaveAttribute("data-status", "manual");
  await page.getByTestId("slot-4").click();
  await page.getByRole("button", { name: "해당 없음" }).click();
  await expect(page.getByTestId("slot-4")).toHaveAttribute("data-status", "skipped");
  await expect(page.getByTestId("progress-text")).toHaveText("3 / 9 처리 · 등록 도서 2권");
  await page.getByTestId("slot-4").click();
  await page.getByRole("button", { name: "선택 삭제" }).click();
  await expect(page.getByTestId("slot-4")).toHaveAttribute("data-status", "empty");
  await expect(page.getByTestId("progress-text")).toHaveText("2 / 9 처리 · 등록 도서 2권");
  // 다른 칸 유지
  await expect(page.getByTestId("slot-0")).toContainText("데미안");
});

test("TC06/TC07/TC09 직접 등록 표지 첨부·거절, 새로고침 후 복원", async ({ page }, testInfo) => {
  await page.goto("/write");
  await page.getByTestId("nickname").fill("표지테스트");
  // 제목만 등록
  await page.getByTestId("slot-2").click();
  await page.getByRole("button", { name: "직접 등록", exact: true }).click();
  await page.getByTestId("manual-modal").getByRole("button", { name: "직접 등록" }).click();
  await expect(page.getByTestId("manual-error")).toHaveText("책 제목을 입력해 주세요.");
  await page.getByLabel("책 제목").fill("제목만 있는 책");
  await page.getByTestId("manual-modal").getByRole("button", { name: "직접 등록" }).click();
  await expect(page.getByTestId("slot-2")).toHaveAttribute("data-status", "manual");

  // 잘못된 파일(위장 PNG) 거절 → 기존 값 유지
  await page.getByTestId("slot-3").click();
  await page.getByRole("button", { name: "직접 등록", exact: true }).click();
  await page.getByLabel("책 제목").fill("표지 있는 책");
  await page.getByTestId("manual-file").setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not an image at all") });
  await expect(page.getByTestId("manual-error")).toContainText("JPEG, PNG, WebP");
  // 5MB 초과 거절
  await page.getByTestId("manual-file").setInputFiles({ name: "big.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 10) });
  await expect(page.getByTestId("manual-error")).toContainText("5MB");
  // 손상 파일(시그니처만 PNG)
  await page.getByTestId("manual-file").setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.concat([makePng(4, 4).subarray(0, 20), Buffer.alloc(40)]) });
  await expect(page.getByTestId("manual-error")).toContainText("손상");
  // 정상 이미지 + 권한 확인 필수
  await page.getByTestId("manual-file").setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: makePng(60, 80) });
  await expect(page.getByAltText("첨부한 표지 미리보기")).toBeVisible();
  await page.getByTestId("manual-modal").getByRole("button", { name: "직접 등록" }).click();
  await expect(page.getByTestId("manual-error")).toContainText("이용 권한");
  await page.getByLabel(/이용 권한이 있는 이미지/).check();
  await page.getByTestId("manual-modal").getByRole("button", { name: "직접 등록" }).click();
  await expect(page.getByTestId("slot-3")).toHaveAttribute("data-status", "manual");
  await expect(page.getByTestId("slot-3").locator("img")).toHaveAttribute("src", /^blob:/);

  // 취소 시 원본 유지
  await page.getByTestId("slot-2").click();
  await page.getByRole("button", { name: "직접 등록", exact: true }).click();
  await page.getByLabel("책 제목").fill("바뀐 제목");
  await page.getByTestId("manual-modal").getByRole("button", { name: "취소" }).click();
  await expect(page.getByTestId("slot-2")).toContainText("제목만 있는 책");

  // 테마 변경 후 새로고침 → 복원
  await page.getByTestId("theme-picker").getByRole("button", { name: "미드나잇" }).click();
  await expect(page.getByTestId("save-status")).toContainText("임시저장 완료");
  await page.reload();
  await expect(page.getByTestId("nickname")).toHaveValue("표지테스트");
  await expect(page.getByTestId("slot-2")).toContainText("제목만 있는 책");
  await expect(page.getByTestId("slot-3").locator("img")).toHaveAttribute("src", /^blob:/);
  await expect(page.getByTestId("theme-picker").getByRole("button", { name: "미드나잇" })).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("live-canvas").screenshot({ path: testInfo.outputPath("live-canvas-night.png") });
});

test("TC11/TC12/TC21 장문 제목·3개 테마 PNG 저장 (1080×1080, image/png)", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "PC 다운로드 경로 검증");
  await page.goto("/write");
  await page.getByTestId("nickname").fill("아주긴닉네임을가진독서가");
  await page.getByTestId("slot-0").click();
  await page.getByRole("button", { name: "직접 등록", exact: true }).click();
  await page.getByLabel("책 제목").fill("아주 아주 길고 긴 제목을 가진 책의 이름은 과연 어디까지 표시될 수 있을까요 그리고 말줄임은 정상일까");
  await page.getByLabel("저자").fill("매우 긴 저자 이름 외 여러 명의 공동 저자들");
  await page.getByTestId("manual-modal").getByRole("button", { name: "직접 등록" }).click();
  await searchAndPick(page, 8, "채식", "채식주의자");
  await page.goto("/preview");
  // 빈 칸 안내는 이미지 외부에 표시
  await expect(page.getByTestId("preview-notices")).toContainText("7칸이 비어 있어요");
  for (const theme of ["크리스마스", "빈티지", "미드나잇"]) {
    await page.getByTestId("theme-picker").getByRole("button", { name: theme }).click();
    await expect(page.getByTestId("final-canvas")).toHaveAttribute("data-rendered", "1");
    // Node Playwright 는 비ASCII blob 다운로드 이름을 "download" 로 보고하는 문제가 있어(Python Playwright·실제 Chrome 은 정상)
    // 앱이 실제로 지정한 a[download] 값을 직접 확인한다.
    await page.evaluate(() => {
      const w = window as unknown as { __dlNames: string[] };
      w.__dlNames = [];
      const o = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
        w.__dlNames.push(this.download);
        return o.call(this);
      };
    });
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download").click()]);
    const names = await page.evaluate(() => (window as unknown as { __dlNames: string[] }).__dlNames);
    expect(names.at(-1)).toBe("reading-wrapped-2026-아주긴닉네임을가진독서가.png");
    const file = testInfo.outputPath(`card-${theme}.png`);
    await dl.saveAs(file);
    const buf = readFileSync(file);
    expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(buf.readUInt32BE(16)).toBe(1080);
    expect(buf.readUInt32BE(20)).toBe(1080);
    await expect(page.getByTestId("save-msg")).toContainText("다운로드를 시작");
  }
  // 저장만 한 결과는 갤러리에 나오지 않음 (TC13 — 데모 로컬 갤러리 기준)
  await page.goto("/gallery");
  await expect(page.getByTestId("gallery-list")).not.toContainText("아주긴닉네임을가진독서가");
});

test("저장·공개 조건: 닉네임/도서 없으면 저장 불가 안내", async ({ page }) => {
  await page.goto("/preview");
  await page.getByTestId("download").click();
  await expect(page.getByTestId("save-msg")).toContainText("닉네임");
  await page.getByTestId("open-publish").click();
  await expect(page.getByTestId("publish-dialog")).not.toBeVisible();
});

test("TC14/TC15(데모) 공개 동의 기본 미선택 → 동의 후 공개 → 갤러리·상세 표시", async ({ page }) => {
  await page.goto("/write");
  await page.getByTestId("nickname").fill("공개테스터");
  await searchAndPick(page, 0, "모순", "모순");
  await page.goto("/preview");
  await page.getByTestId("open-publish").click();
  await expect(page.getByTestId("consent")).not.toBeChecked();
  await expect(page.getByTestId("publish")).toBeDisabled();
  await expect(page.getByTestId("publish-dialog")).toContainText("이미 다른 사람이 저장한 이미지는 회수할 수 없습니다");
  await page.getByTestId("consent").check();
  await page.getByTestId("publish").click();
  await expect(page).toHaveURL(/\/gallery\/demo-/);
  await expect(page.getByRole("heading", { name: "공개테스터의 책장" })).toBeVisible();
  await expect(page.getByTestId("owner-controls")).toBeVisible();
  await page.goto("/gallery");
  await expect(page.getByTestId("gallery-list")).toContainText("공개테스터");
  await expect(page.getByTestId("gallery-list")).toContainText("내 브라우저");
});

test("TC10 다중 탭 수정 충돌 안내", async ({ page, context }) => {
  await page.goto("/write");
  await page.getByTestId("nickname").fill("탭1");
  await expect(page.getByTestId("save-status")).toContainText("임시저장 완료");
  const p2 = await context.newPage();
  await p2.goto("/write");
  await expect(p2.getByTestId("nickname")).toHaveValue("탭1");
  await p2.getByTestId("nickname").fill("탭2에서 수정");
  await expect(p2.getByTestId("save-status")).toContainText("임시저장 완료");
  await expect(page.getByTestId("tab-conflict")).toBeVisible();
  await page.getByRole("button", { name: "최신본 불러오기" }).click();
  await expect(page.getByTestId("nickname")).toHaveValue("탭2에서 수정");
  await p2.close();
});

test("F-002 검색 오류·빈 결과·지연 응답 순서 처리 (TC04)", async ({ page }) => {
  await page.goto("/write");
  await page.getByTestId("slot-0").click();
  // 빈 결과
  await page.locator("#book-search-q").fill("존재하지않는책제목");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page.getByTestId("search-empty")).toBeVisible();
  // 429 → 오류 상태 + 재시도/직접 등록
  await page.route("**/api/books/search**", (r) =>
    r.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { code: "RATE_LIMITED", message: "요청이 많아요." } }) }),
  );
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page.getByTestId("search-error")).toContainText("요청이 많아요");
  await expect(page.getByTestId("search-error").getByRole("button", { name: "다시 시도" })).toBeVisible();
  await expect(page.getByTestId("search-error").getByRole("button", { name: "직접 등록하기" })).toBeVisible();
  await page.unroute("**/api/books/search**");
  // 지연된 이전 응답이 최신 결과를 덮지 않음
  await page.route("**/api/books/search?q=%EB%8D%B0**", async (r) => {
    await new Promise((x) => setTimeout(x, 1500));
    await r.continue();
  });
  await page.locator("#book-search-q").fill("데");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await page.locator("#book-search-q").fill("아몬드");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page.getByTestId("search-results")).toContainText("아몬드");
  await page.waitForTimeout(2000);
  await expect(page.getByTestId("search-results")).not.toContainText("데미안");
});

test("TC23 모달 키보드 접근성: ESC 닫기·포커스 복귀", async ({ page }) => {
  await page.goto("/write");
  const slot = page.getByTestId("slot-5");
  await slot.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("search-modal")).toBeVisible();
  await expect(page.locator("#book-search-q")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("search-modal")).not.toBeVisible();
  await expect(slot).toBeFocused();
  await expect(page.getByTestId("slot-5")).toHaveAttribute("data-status", "empty");
});

for (const width of [320, 375, 390, 768, 1440]) {
  test(`TC23 수평 스크롤 없음 @${width}px`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "뷰포트를 직접 지정");
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/write", "/preview", "/gallery", "/policy"]) {
      await page.goto(path);
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} @${width}`).toBeLessThanOrEqual(0);
    }
  });
}

test("갤러리 예시·상세 및 없는 ID 처리", async ({ page }) => {
  await page.goto("/gallery");
  await expect(page.getByTestId("gallery-list")).toContainText("예시");
  await page.goto("/gallery/does-not-exist");
  await expect(page.getByTestId("detail-notfound")).toBeVisible();
});
