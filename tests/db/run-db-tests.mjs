// DB 마이그레이션·RLS·RPC 권한 테스트
// 로컬 PostgreSQL 16 바이너리로 임시 클러스터를 띄우고, Supabase 스텁 + 실제 마이그레이션을 적용한 뒤
// anon / authenticated(서로 다른 UID) / service_role 역할로 접근 제어를 검증한다.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import pg from "pg";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const PGBIN = process.env.PGBIN ?? "/usr/lib/postgresql/16/bin";
if (!existsSync(path.join(PGBIN, "initdb"))) {
  console.error(`PostgreSQL 바이너리를 찾을 수 없습니다: ${PGBIN} (PGBIN 환경변수로 지정)`);
  process.exit(2);
}

const dir = mkdtempSync(path.join(tmpdir(), "rw-pg-"));
const data = path.join(dir, "data");
const port = 54000 + Math.floor(Math.random() * 900);
const asUser = process.getuid && process.getuid() === 0 ? ["-u", "nobody"] : [];
// root 로 실행 중이면 postgres 가 거부하므로 nobody 로 실행
const run = (bin, args) =>
  asUser.length
    ? execFileSync("setpriv", ["--reuid=65534", "--regid=65534", "--clear-groups", path.join(PGBIN, bin), ...args], { stdio: "pipe" })
    : execFileSync(path.join(PGBIN, bin), args, { stdio: "pipe" });
if (asUser.length) execFileSync("chown", ["-R", "65534:65534", dir]);
run("initdb", ["-D", data, "-U", "postgres", "--auth=trust", "-E", "UTF8", "--locale=C.UTF-8"]);
writeFileSync(path.join(data, "postgresql.auto.conf"), `port=${port}\nunix_socket_directories='${dir}'\nlisten_addresses=''\n`);
const server = asUser.length
  ? spawn("setpriv", ["--reuid=65534", "--regid=65534", "--clear-groups", path.join(PGBIN, "postgres"), "-D", data], { stdio: "ignore" })
  : spawn(path.join(PGBIN, "postgres"), ["-D", data], { stdio: "ignore" });

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const c = new pg.Client({ host: dir, port, user: "postgres", database: "postgres" });
      await c.connect();
      return c;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error("postgres 시작 실패");
}

const results = [];
let db;
const A = randomUUID();
const B = randomUUID();

async function as(role, uid, sql, params = []) {
  await db.query("begin");
  try {
    await db.query(`set local role ${role}`);
    await db.query("select set_config('request.jwt.claims', $1, true)", [uid ? JSON.stringify({ sub: uid, role }) : ""]);
    const r = await db.query(sql, params);
    await db.query("commit");
    return r;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}
async function expectError(fn, pattern) {
  try {
    await fn();
  } catch (e) {
    if (pattern.test(e.message)) return e.message;
    throw new Error(`예상과 다른 오류: ${e.message} (기대: ${pattern})`);
  }
  throw new Error(`오류가 발생해야 하지만 성공함 (기대: ${pattern})`);
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
async function test(id, name, fn) {
  try {
    await fn();
    results.push({ id, name, ok: true });
    console.log(`  ✓ ${id} ${name}`);
  } catch (e) {
    results.push({ id, name, ok: false, error: e.message });
    console.log(`  ✗ ${id} ${name}\n      ${e.message}`);
  }
}

const items = (overrides = {}) =>
  Array.from({ length: 9 }, (_, i) => {
    const cat = `C0${i + 1}`;
    return overrides[cat] ? { categoryId: cat, ...overrides[cat] } : { categoryId: cat, status: "empty" };
  });

const save = (uid, nick, theme, its, rev) =>
  as("authenticated", uid, "select public.save_review_draft($1,$2,$3,$4::jsonb,$5) as r", [2026, nick, theme, JSON.stringify(its), rev]).then(
    (x) => x.rows[0].r,
  );
const publish = (uid, id, rev, consent = true) =>
  as("authenticated", uid, "select public.publish_review($1,$2,$3) as r", [id, rev, consent]).then((x) => x.rows[0].r);
const listPublic = (cursorAt = null, cursorId = null, limit = 12) =>
  as("anon", null, "select public.list_public_reviews(2026,$1,$2,$3) as s", [cursorAt, cursorId, limit]).then((x) => x.rows.map((r) => r.s));

try {
  db = await connect();
  await db.query(readFileSync(path.join(root, "tests/db/supabase-stub.sql"), "utf8"));
  await db.query(readFileSync(path.join(root, "supabase/migrations/20261204000000_init.sql"), "utf8"));
  // 마이그레이션 재실행 가능 여부(멱등) 확인
  await db.query(readFileSync(path.join(root, "supabase/migrations/20261204000000_init.sql"), "utf8"));
  const users = [A, B, ...Array.from({ length: 5 }, () => randomUUID())];
  for (const u of users) await db.query("insert into auth.users(id) values ($1)", [u]);
  globalThis.__users = users;

  // 서버 어댑터 역할로 도서 등록
  const book = async (id, title, coverPolicy = "display") =>
    (
      await as(
        "service_role",
        null,
        "select public.upsert_book('yes24',$1,'9788936434120',$2,'저자','출판사','2020-01-01','https://image.yes24.com/goods/1/XL',$3,'https://www.yes24.com/product/goods/1') as id",
        [id, title, coverPolicy],
      )
    ).rows[0].id;
  const book1 = await book("1001", "데미안");
  const book2 = await book("1002", "아몬드", "full");

  console.log("DB / RLS / RPC 테스트");

  await test("TC01", "익명 UID 로 초안 생성·조회, 미인증 저장 거부", async () => {
    const r = await save(A, "겨울서재", "forest", items({ C01: { status: "selected", bookId: book1 } }), null);
    assert(r.reviewId && r.revision === 1, "초안 생성 실패");
    const mine = (await as("authenticated", A, "select public.get_my_review(2026) as r")).rows[0].r;
    assert(mine.reviewId === r.reviewId && mine.items[0].book.title === "데미안", "본인 초안 조회 실패");
    await expectError(() => as("anon", null, "select public.save_review_draft(2026,'x','forest','[]'::jsonb,null)"), /permission denied/);
    await expectError(() => as("authenticated", null, "select public.save_review_draft(2026,'x','forest',$1::jsonb,null)", [JSON.stringify(items())]), /AUTH_REQUIRED/);
  });

  await test("TC02", "같은 닉네임 두 사용자의 데이터·권한 분리", async () => {
    const rb = await save(B, "겨울서재", "night", items({ C02: { status: "manual", title: "직접 입력 책" } }), null);
    const ra = (await as("authenticated", A, "select public.get_my_review(2026) as r")).rows[0].r;
    assert(ra.reviewId !== rb.reviewId, "리뷰가 분리되지 않음");
    const seen = await as("authenticated", B, "select review_id from public.reviews");
    assert(seen.rows.length === 1 && seen.rows[0].review_id === rb.reviewId, "B 가 A 의 리뷰를 조회할 수 있음");
    const itemsSeen = await as("authenticated", B, "select count(*)::int n from public.review_items where review_id = $1", [ra.reviewId]);
    assert(itemsSeen.rows[0].n === 0, "B 가 A 의 항목을 조회할 수 있음");
  });

  await test("TC10", "서버 revision 충돌 감지", async () => {
    const cur = (await as("authenticated", A, "select public.get_my_review(2026) as r")).rows[0].r;
    await save(A, "겨울서재", "paper", items({ C01: { status: "selected", bookId: book1 } }), cur.revision);
    await expectError(() => save(A, "겨울서재", "night", items(), cur.revision), /REVISION_CONFLICT/);
  });

  await test("TC13", "공개 전 초안·다운로드만 한 결과는 갤러리에 노출되지 않음", async () => {
    const list = await listPublic();
    assert(list.length === 0, "공개하지 않은 결산이 목록에 노출됨");
    const cur = (await as("authenticated", A, "select public.get_my_review(2026) as r")).rows[0].r;
    const d = (await as("anon", null, "select public.get_public_review($1) as r", [cur.reviewId])).rows[0].r;
    assert(d === null, "비공개 결산 상세가 노출됨");
    const t = await as("anon", null, "select count(*)::int n from public.reviews").catch((e) => e.message);
    assert(typeof t === "string" && /permission denied/.test(t), "anon 이 reviews 테이블을 직접 조회할 수 있음");
  });

  await test("TC14", "동의 없는 공개 요청 서버 거절", async () => {
    const cur = (await as("authenticated", A, "select public.get_my_review(2026) as r")).rows[0].r;
    await expectError(() => publish(A, cur.reviewId, cur.revision, false), /CONSENT_REQUIRED/);
    await expectError(() => publish(A, cur.reviewId, cur.revision, null), /CONSENT_REQUIRED/);
  });

  await test("TC15/TC21", "공개 후 다른 사용자(anon)가 스냅샷 조회 — 닉네임·책·테마 일치, 내부 필드 미포함", async () => {
    const cur = (await as("authenticated", A, "select public.get_my_review(2026) as r")).rows[0].r;
    const p = await publish(A, cur.reviewId, cur.revision);
    assert(p.reviewId === cur.reviewId, "공개 실패");
    const list = await listPublic();
    assert(list.length === 1, "공개 목록에 1건이어야 함");
    const s = list[0];
    assert(s.nickname === "겨울서재" && s.theme === "paper" && s.items[0].title === "데미안" && s.bookCount === 1, "스냅샷 내용 불일치");
    const json = JSON.stringify(s);
    assert(!json.includes(A) && !json.includes("user_id") && !json.includes("consent"), "스냅샷에 내부 필드 노출");
    assert(s.items[0].cover.type === "placeholder", "display 정책 표지는 공개 카드에서 대체표지여야 함");
    const asB = (await as("authenticated", B, "select public.get_public_review($1) as r", [cur.reviewId])).rows[0].r;
    assert(asB.isOwner === false && asB.snapshot.reviewId === cur.reviewId, "B 의 상세 조회 결과 이상");
    const asA = (await as("authenticated", A, "select public.get_public_review($1) as r", [cur.reviewId])).rows[0].r;
    assert(asA.isOwner === true, "소유자 표시 실패");
  });

  await test("TC16", "동일 revision 재공개 멱등 처리 — 중복 없음", async () => {
    const cur = (await as("authenticated", A, "select public.get_my_review(2026) as r")).rows[0].r;
    const p2 = await publish(A, cur.reviewId, cur.revision);
    assert(p2.idempotent === true, "멱등 응답이 아님");
    assert((await listPublic()).length === 1, "중복 공개 발생");
  });

  await test("TC18", "B 의 A 결산 수정·공개·해제·삭제 거절, 원본 유지", async () => {
    const cur = (await as("authenticated", A, "select public.get_my_review(2026) as r")).rows[0].r;
    await expectError(() => publish(B, cur.reviewId, cur.revision), /FORBIDDEN/);
    await expectError(() => as("authenticated", B, "select public.unpublish_review($1)", [cur.reviewId]), /FORBIDDEN/);
    await expectError(() => as("authenticated", B, "select public.delete_review($1)", [cur.reviewId]), /FORBIDDEN/);
    await expectError(
      () => as("authenticated", B, "update public.reviews set theme='night' where review_id=$1", [cur.reviewId]),
      /permission denied/,
    );
    const del = await as("authenticated", B, "delete from public.reviews where review_id=$1", [cur.reviewId]);
    assert(del.rowCount === 0, "B 가 A 의 리뷰를 직접 삭제함");
    await expectError(
      () => as("authenticated", B, "insert into public.review_items(review_id,category_id,status) values ($1,'C01','empty')", [cur.reviewId]),
      /permission denied/,
    );
    assert((await listPublic()).length === 1, "A 의 공개본이 손상됨");
  });

  await test("TC22a", "소유자도 public_snapshot 직접 수정 불가(동의·검증 우회 차단), books 직접 쓰기 불가", async () => {
    const cur = (await as("authenticated", A, "select public.get_my_review(2026) as r")).rows[0].r;
    await expectError(
      () => as("authenticated", A, "update public.reviews set public_snapshot='{}'::jsonb where review_id=$1", [cur.reviewId]),
      /permission denied/,
    );
    await expectError(
      () => as("authenticated", A, "insert into public.books(dedupe_key,source,title) values ('x','yes24','가짜')"),
      /permission denied/,
    );
    await expectError(
      () => as("authenticated", A, "select public.upsert_book('yes24','x',null,'가짜',null,null,null,'https://evil.example/x.png','full',null)"),
      /permission denied/,
    );
  });

  await test("TC22b", "입력 검증: XSS 닉네임·존재하지 않는 bookId·잘못된 질문 순서 거절", async () => {
    await expectError(() => save(randomUUIDUser(), "<script>", "forest", items(), null), /VALIDATION_ERROR:nickname/);
    const C = globalThis.__users[2];
    await expectError(() => save(C, "닉", "forest", items({ C01: { status: "selected", bookId: randomUUID() } }), null), /VALIDATION_ERROR:bookId/);
    const bad = items();
    bad[0].categoryId = "C02";
    await expectError(() => save(C, "닉", "forest", bad, null), /VALIDATION_ERROR:categoryId/);
    await expectError(() => save(C, "닉", "rainbow", items(), null), /VALIDATION_ERROR:theme/);
  });

  await test("TC19", "공개 후 초안 수정은 재공개 전까지 공개본에 영향 없음", async () => {
    const cur = (await as("authenticated", A, "select public.get_my_review(2026) as r")).rows[0].r;
    const s1 = await save(A, "새닉네임", "night", items({ C01: { status: "selected", bookId: book2 }, C03: { status: "skipped" } }), cur.revision);
    let pub = (await listPublic())[0];
    assert(pub.nickname === "겨울서재" && pub.theme === "paper" && pub.items[0].title === "데미안", "재공개 전에 공개본이 변경됨");
    await publish(A, s1.reviewId, s1.revision);
    pub = (await listPublic())[0];
    assert(pub.nickname === "새닉네임" && pub.theme === "night" && pub.items[0].title === "아몬드" && pub.items[2].status === "skipped", "재공개 후 갱신 안 됨");
    assert(pub.items[0].cover.type === "remote", "full 정책 표지는 공개 카드에 포함되어야 함");
    assert((await listPublic()).length === 1, "재공개가 중복 생성됨");
  });

  await test("TC17", "갤러리 페이지네이션 — 중복·누락 없음, 비공개 ID 404(null)", async () => {
    const extra = globalThis.__users.slice(2);
    for (const [i, u] of extra.entries()) {
      const r = await save(u, `독자${i}`, "forest", items({ C05: { status: "manual", title: `책${i}` } }), null);
      await publish(u, r.reviewId, r.revision);
    }
    const all = await listPublic(null, null, 50);
    assert(all.length === 6, `공개 6건이어야 함 (실제 ${all.length})`);
    const seen = [];
    let cursor = [null, null];
    for (let guard = 0; guard < 10; guard++) {
      const page = await listPublic(cursor[0], cursor[1], 4);
      seen.push(...page.map((s) => s.reviewId));
      if (page.length < 4) break;
      const last = page[page.length - 1];
      cursor = [last.publishedAt, last.reviewId];
    }
    assert(seen.length === 6 && new Set(seen).size === 6, "페이지 간 중복 또는 누락");
    assert(JSON.stringify(seen) === JSON.stringify(all.map((s) => s.reviewId)), "정렬 순서 불일치");
    const nf = (await as("anon", null, "select public.get_public_review($1) as r", [randomUUID()])).rows[0]?.r ?? null;
    assert(nf === null, "존재하지 않는 ID 가 null 이 아님");
  });

  await test("TC20", "Storage 소유권·공개 표지 접근, 공개 해제·삭제 후 차단", async () => {
    const C = globalThis.__users[2];
    const asset = randomUUID();
    const pathC = `${C}/${asset}.jpg`;
    await as("authenticated", C, "insert into storage.objects(bucket_id,name,owner) values ('covers',$1,$2)", [pathC, C]);
    await expectError(
      () => as("authenticated", B, "insert into storage.objects(bucket_id,name,owner) values ('covers',$1,$2)", [`${C}/${randomUUID()}.jpg`, B]),
      /row-level security/,
    );
    // 다른 사용자의 자산 ID 참조 거절
    const bRev = (await as("authenticated", B, "select public.get_my_review(2026) as r")).rows[0].r.revision;
    await expectError(
      () => save(B, "겨울서재", "night", items({ C02: { status: "manual", title: "x", coverAssetId: asset } }), bRev),
      /VALIDATION_ERROR:coverAssetId/,
    );
    const anonBefore = await as("anon", null, "select count(*)::int n from storage.objects where name=$1", [pathC]);
    assert(anonBefore.rows[0].n === 0, "비공개 표지가 anon 에 노출됨");
    const cur = (await as("authenticated", C, "select public.get_my_review(2026) as r")).rows[0].r;
    const s = await save(C, "독자0", "forest", items({ C05: { status: "manual", title: "책0", coverAssetId: asset } }), cur.revision);
    await publish(C, s.reviewId, s.revision);
    const anonAfter = await as("anon", null, "select count(*)::int n from storage.objects where name=$1", [pathC]);
    assert(anonAfter.rows[0].n === 1, "공개 표지에 anon 접근 불가");
    const p = (await as("anon", null, "select public.get_public_cover_path($1,'C05') as p", [s.reviewId])).rows[0].p;
    assert(p === pathC, "공개 표지 경로 조회 실패");
    const snap = (await listPublic()).find((x) => x.reviewId === s.reviewId);
    assert(snap.items[4].cover.type === "asset" && !JSON.stringify(snap).includes(C), "스냅샷에 내부 경로/UID 노출");

    await as("authenticated", C, "select public.unpublish_review($1)", [s.reviewId]);
    assert(!(await listPublic()).some((x) => x.reviewId === s.reviewId), "공개 해제 후 목록에 남음");
    const d = (await as("anon", null, "select public.get_public_review($1) as r", [s.reviewId])).rows[0].r;
    assert(d === null, "공개 해제 후 상세 접근 가능");
    const anonUnpub = await as("anon", null, "select count(*)::int n from storage.objects where name=$1", [pathC]);
    assert(anonUnpub.rows[0].n === 0, "공개 해제 후 표지 접근 가능");
    const mine = (await as("authenticated", C, "select public.get_my_review(2026) as r")).rows[0].r;
    assert(mine && mine.items[4].title === "책0", "공개 해제 후 본인 초안이 유지되어야 함");

    await publish(C, mine.reviewId, mine.revision);
    const del = (await as("authenticated", C, "select public.delete_review($1) as r", [mine.reviewId])).rows[0].r;
    assert(del.paths.includes(pathC), "삭제 시 정리할 표지 경로 반환 실패");
    assert(!(await listPublic()).some((x) => x.reviewId === mine.reviewId), "삭제 후 목록에 남음");
    const gone = (await as("authenticated", C, "select public.get_my_review(2026) as r")).rows[0].r;
    assert(gone === null, "삭제 후 초안이 남음");
    const anonDel = await as("anon", null, "select count(*)::int n from storage.objects where name=$1", [pathC]);
    assert(anonDel.rows[0].n === 0, "삭제 후 표지 접근 가능");
  });

  await test("F-012", "공개 해제는 소유자만, 삭제 후 갤러리 제거", async () => {
    const cur = (await as("authenticated", A, "select public.get_my_review(2026) as r")).rows[0].r;
    await as("authenticated", A, "select public.unpublish_review($1)", [cur.reviewId]);
    assert(!(await listPublic()).some((x) => x.reviewId === cur.reviewId), "공개 해제 실패");
  });
} catch (e) {
  console.error("테스트 실행 실패:", e);
  results.push({ id: "SETUP", name: "setup", ok: false, error: String(e) });
} finally {
  await db?.end().catch(() => {});
  server.kill("SIGINT");
}

function randomUUIDUser() {
  return globalThis.__users[3];
}

const failed = results.filter((r) => !r.ok);
writeFileSync(path.join(root, "tests/db/last-result.json"), JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} 통과`);
process.exit(failed.length ? 1 : 0);
