"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Draft, PublicConfig, PublicSnapshot, SnapshotItem } from "@/types";
import { createDraft, parseDraft, isLocalImageReferenced, progressOf } from "@/lib/draft/model";
import { draftToServerInput, serverReviewToDraft, type ServerReview } from "@/lib/draft/server";
import { browserSupabase, currentSession, ensureAnonymousSession } from "@/lib/client/supabase";
import { api, ApiError } from "@/lib/client/api";
import { deleteImage, getImage, putImage } from "@/lib/client/idb";
import { readDemoPosts, writeDemoPosts, type DemoPost } from "@/lib/client/demo-gallery";
import { CATEGORY_IDS } from "@/config/categories";
import { normalizeNickname } from "@/lib/validation/nickname";

type AuthStatus = "demo" | "idle" | "pending" | "ready" | "failed";
type SaveStatus = "idle" | "saving" | "saved" | "error";

interface AppState {
  config: PublicConfig;
  hydrated: boolean;
  draft: Draft;
  saveStatus: SaveStatus;
  authStatus: AuthStatus;
  uid: string | null;
  localImages: Record<string, string>;
  missingImages: string[];
  externalDraft: Draft | null;
  toast: (msg: string) => void;
  update: (fn: (d: Draft) => Draft) => void;
  ensureAuth: () => Promise<string | null>;
  getToken: () => Promise<string | null>;
  addLocalImage: (blob: Blob) => Promise<string>;
  releaseLocalImage: (id: string, nextItems: Draft["items"]) => void;
  acceptExternal: () => void;
  keepMine: () => void;
  resetDraft: () => Promise<void>;
  publish: (opts?: { force?: boolean }) => Promise<{ reviewId: string }>;
  unpublish: (reviewId: string) => Promise<void>;
  deleteReview: (reviewId: string) => Promise<void>;
  selectBookOnServer: (book: import("@/types").StandardBook) => Promise<string | null>;
}

const Ctx = createContext<AppState | null>(null);

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside provider");
  return v;
}

const draftKey = (year: number) => `rw:draft:${year}`;

function readStored(year: number): { draft: Draft | null; corrupt: boolean } {
  try {
    const raw = localStorage.getItem(draftKey(year));
    if (!raw) return { draft: null, corrupt: false };
    const d = parseDraft(JSON.parse(raw));
    return d && d.year === year ? { draft: d, corrupt: false } : { draft: null, corrupt: true };
  } catch {
    return { draft: null, corrupt: true };
  }
}

export function AppProvider({ config, children }: { config: PublicConfig; children: ReactNode }) {
  const year = config.year;
  const [draft, setDraft] = useState<Draft>(() => createDraft(year));
  const [hydrated, setHydrated] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [authStatus, setAuthStatus] = useState<AuthStatus>(config.mode === "demo" ? "demo" : "idle");
  const [uid, setUid] = useState<string | null>(config.mode === "demo" ? "demo" : null);
  const [localImages, setLocalImages] = useState<Record<string, string>>({});
  const [missingImages, setMissingImages] = useState<string[]>([]);
  const [externalDraft, setExternalDraft] = useState<Draft | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const baseRev = useRef(0); // 이 탭이 마지막으로 읽거나 쓴 저장본의 localRevision
  const sbRef = useRef<SupabaseClient | null>(null);
  const authPromise = useRef<Promise<string | null> | null>(null);
  const skipPersist = useRef(true);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 3500);
  }, []);

  const sb = useCallback(() => {
    if (config.mode !== "supabase" || !config.supabaseUrl || !config.supabaseAnonKey) return null;
    sbRef.current ??= browserSupabase(config.supabaseUrl, config.supabaseAnonKey);
    return sbRef.current;
  }, [config]);

  // ---- 최초 복구 (F-007) ----
  // 외부 저장소(localStorage)·인증 상태와의 동기화이므로 effect 내 setState 를 의도적으로 사용한다.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const { draft: stored, corrupt } = readStored(year);
    if (corrupt) toast("저장된 초안을 복구하지 못했어요. 새로 작성해 주세요.");
    if (stored) {
      baseRev.current = stored.localRevision;
      // 외부 저장소(localStorage)에서 1회 복원 — SSR 과 첫 렌더 불일치를 피하기 위해 마운트 후 설정
      setDraft(stored);
    }
    setHydrated(true);
    // 열람 화면에서도 기존 세션은 조용히 확인 (익명 가입은 만들지 않음)
    const client = sb();
    if (client) {
      currentSession(client).then((s) => {
        if (s) {
          setUid(s.uid);
          setAuthStatus("ready");
        }
      });
    }
  }, [year, sb, toast]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // ---- 첨부 이미지 로딩 ----
  useEffect(() => {
    if (!hydrated) return;
    const ids = draft.items.flatMap((i) => (i.status === "manual" && i.localImageId ? [i.localImageId] : []));
    const toLoad = ids.filter((id) => !localImages[id] && !missingImages.includes(id));
    if (!toLoad.length) return;
    let cancelled = false;
    (async () => {
      const add: Record<string, string> = {};
      const missing: string[] = [];
      for (const id of toLoad) {
        try {
          const b = await getImage(id);
          if (b) add[id] = URL.createObjectURL(b);
          else missing.push(id);
        } catch {
          missing.push(id);
        }
      }
      if (cancelled) return;
      if (Object.keys(add).length) setLocalImages((m) => ({ ...m, ...add }));
      if (missing.length) setMissingImages((m) => [...m, ...missing]);
    })();
    return () => {
      cancelled = true;
    };
  }, [draft.items, hydrated, localImages, missingImages]);

  // ---- 로컬 임시저장 + 다중 탭 충돌 확인 ----
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!hydrated) return;
    if (skipPersist.current) {
      skipPersist.current = false;
      return;
    }
    // 변경 즉시 동기 저장 — 직후 새로고침·뒤로가기에도 유실되지 않도록 (초안 크기는 수 KB)
    try {
      const { draft: other } = readStored(year);
      if (other && other.localRevision > baseRev.current && other.updatedAt !== draft.updatedAt) {
        setExternalDraft(other);
        setSaveStatus("error");
        return;
      }
      setSaveStatus("saving");
      localStorage.setItem(draftKey(year), JSON.stringify(draft));
      baseRev.current = draft.localRevision;
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
    }
  }, [draft, hydrated, year]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== draftKey(year) || !e.newValue) return;
      try {
        const other = parseDraft(JSON.parse(e.newValue));
        if (other && other.localRevision > baseRev.current) setExternalDraft(other);
      } catch {
        /* 무시 */
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [year]);

  const update = useCallback((fn: (d: Draft) => Draft) => setDraft((d) => fn(d)), []);

  const acceptExternal = useCallback(() => {
    if (!externalDraft) return;
    baseRev.current = externalDraft.localRevision;
    skipPersist.current = true;
    setDraft(externalDraft);
    setExternalDraft(null);
    setSaveStatus("saved");
  }, [externalDraft]);

  const keepMine = useCallback(() => {
    if (!externalDraft) return;
    const rev = Math.max(externalDraft.localRevision, draft.localRevision) + 1;
    baseRev.current = externalDraft.localRevision;
    setExternalDraft(null);
    setDraft((d) => ({ ...d, localRevision: rev, updatedAt: new Date().toISOString() }));
  }, [externalDraft, draft.localRevision]);

  // ---- 인증 (F-001) ----
  const ensureAuth = useCallback(async () => {
    if (config.mode === "demo") return "demo";
    const client = sb();
    if (!client) return null;
    authPromise.current ??= (async () => {
      setAuthStatus("pending");
      try {
        const s = await ensureAnonymousSession(client);
        if (!s) throw new Error("no session");
        setUid(s.uid);
        setAuthStatus("ready");
        return s.uid;
      } catch {
        setAuthStatus("failed");
        authPromise.current = null;
        return null;
      }
    })();
    return authPromise.current;
  }, [config.mode, sb]);

  const getToken = useCallback(async () => {
    const client = sb();
    if (!client) return null;
    const { data } = await client.auth.getSession();
    return data.session?.access_token ?? null;
  }, [sb]);

  // UID 불일치 초안은 복원하지 않음 / 로컬 초안이 없으면 서버 초안 복구
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!hydrated || config.mode !== "supabase" || authStatus !== "ready" || !uid) return;
    if (draft.ownerUid && draft.ownerUid !== uid) {
      toast("다른 세션에서 작성된 초안은 복원하지 않았어요.");
      // 인증(외부 시스템) 결과에 따른 초안 소유권 동기화
      setDraft(createDraft(year, uid));
      return;
    }
    if (!draft.ownerUid) {
      const empty = progressOf(draft.items).handled === 0 && !draft.nickname;
      if (empty && !draft.reviewId) {
        (async () => {
          try {
            const token = await getToken();
            const r = await api<ServerReview | null>(`/api/me/review?year=${year}`, { token });
            setDraft(r ? serverReviewToDraft(r, uid) : (d) => ({ ...d, ownerUid: uid }));
          } catch {
            setDraft((d) => ({ ...d, ownerUid: uid }));
          }
        })();
      } else {
        setDraft((d) => ({ ...d, ownerUid: uid }));
      }
    }
  }, [hydrated, config.mode, authStatus, uid, draft.ownerUid, draft.items, draft.nickname, draft.reviewId, year, toast, getToken]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // ---- 로컬 이미지 ----
  const addLocalImage = useCallback(async (blob: Blob) => {
    const id = `img-${crypto.randomUUID()}`;
    await putImage(id, blob);
    setLocalImages((m) => ({ ...m, [id]: URL.createObjectURL(blob) }));
    return id;
  }, []);

  const releaseLocalImage = useCallback((id: string, nextItems: Draft["items"]) => {
    if (isLocalImageReferenced(nextItems, id)) return;
    deleteImage(id).catch(() => {});
    setLocalImages((m) => {
      if (m[id]) URL.revokeObjectURL(m[id]);
      const n = { ...m };
      delete n[id];
      return n;
    });
  }, []);

  const resetDraft = useCallback(async () => {
    // 데모 전용 초기화: 로컬 초안만 초기화 (공개 게시물 삭제와 분리)
    for (const it of draft.items) if (it.status === "manual" && it.localImageId) await deleteImage(it.localImageId).catch(() => {});
    setDraft(createDraft(year, uid));
  }, [draft.items, year, uid]);

  // ---- 도서 선택 등록 (운영) ----
  const selectBookOnServer = useCallback(
    async (book: import("@/types").StandardBook) => {
      if (config.mode !== "supabase") return null;
      const u = await ensureAuth();
      if (!u) return null;
      const token = await getToken();
      const r = await api<{ bookId: string }>("/api/books/select", { method: "POST", token, body: { book } });
      return r.bookId;
    },
    [config.mode, ensureAuth, getToken],
  );

  // ---- 공개 (F-010) ----
  const publish = useCallback(
    async (opts: { force?: boolean } = {}) => {
      const nick = normalizeNickname(draft.nickname);
      if (!nick.ok) throw new ApiError(400, "VALIDATION_ERROR", "닉네임을 입력해 주세요.");
      if (progressOf(draft.items).books < 1) throw new ApiError(400, "VALIDATION_ERROR", "책을 한 권 이상 등록해 주세요.");

      if (config.mode === "demo") {
        const id = draft.reviewId ?? `demo-${crypto.randomUUID()}`;
        const coverData: Record<string, string> = {};
        const items: SnapshotItem[] = await Promise.all(
          draft.items.map(async (it, i) => {
            const categoryId = CATEGORY_IDS[i];
            const base = { categoryId, publisher: null, isbn: null, link: null, cover: { type: "placeholder" as const } };
            if (it.status === "selected")
              return { ...base, status: "selected", title: it.book.title, author: it.book.author, source: it.book.source };
            if (it.status === "manual") {
              if (it.localImageId && localImages[it.localImageId]) coverData[categoryId] = await shrinkToDataUrl(localImages[it.localImageId]);
              return { ...base, status: "manual", title: it.title, author: it.author, source: null };
            }
            return { ...base, status: it.status, title: null, author: null, source: null };
          }),
        );
        const post: DemoPost = {
          schemaVersion: 1,
          reviewId: id,
          year,
          nickname: nick.value,
          theme: draft.theme,
          bookCount: progressOf(draft.items).books,
          publishedAt: new Date().toISOString(),
          items,
          demo: true,
          own: true,
          coverData,
        };
        writeDemoPosts([post, ...readDemoPosts().filter((p) => p.reviewId !== id)]);
        setDraft((d) => ({ ...d, reviewId: id, publishedLocalRevision: d.localRevision, publishedAt: post.publishedAt }));
        return { reviewId: id };
      }

      const u = await ensureAuth();
      if (!u) throw new ApiError(401, "AUTH_REQUIRED", "익명 세션을 만들 수 없어 공개할 수 없어요. 새로고침 후 다시 시도해 주세요.");
      let token = await getToken();
      let work: Draft = { ...draft, items: draft.items.slice() };

      // 1) 도서 ID 확정 (선택 시 등록 실패한 항목 재시도)
      for (let i = 0; i < 9; i++) {
        const it = work.items[i];
        if (it.status === "selected" && !it.book.bookId) {
          if (!it.book.token) throw new ApiError(400, "VALIDATION_ERROR", `${i + 1}번째 칸의 책을 다시 검색해 선택해 주세요.`);
          const { bookId } = await api<{ bookId: string }>("/api/books/select", { method: "POST", token, body: { book: it.book } });
          work.items[i] = { ...it, book: { ...it.book, bookId } };
        }
      }
      // 2) 공개에 필요한 첨부 표지 업로드
      for (let i = 0; i < 9; i++) {
        const it = work.items[i];
        if (it.status === "manual" && it.localImageId && (!it.coverAssetId || it.uploadedFrom !== it.localImageId)) {
          const blob = await getImage(it.localImageId).catch(() => undefined);
          if (!blob) {
            work.items[i] = { ...it, coverAssetId: null, uploadedFrom: null };
            continue;
          }
          const form = new FormData();
          form.append("file", blob, "cover.jpg");
          const { assetId } = await api<{ assetId: string }>("/api/me/covers", { method: "POST", token, form });
          work.items[i] = { ...it, coverAssetId: assetId, uploadedFrom: it.localImageId };
        }
      }
      // 3) 서버 초안 저장 (revision 충돌 확인)
      if (opts.force || (work.ownerUid && work.ownerUid !== u)) {
        const cur = await api<ServerReview | null>(`/api/me/review?year=${year}`, { token });
        work = { ...work, ownerUid: u, reviewId: cur?.reviewId ?? null, serverRevision: cur?.revision ?? null };
      }
      let saved: ServerReview;
      try {
        saved = await api<ServerReview>("/api/me/review", { method: "PUT", token, body: draftToServerInput(work) });
      } catch (e) {
        if (e instanceof ApiError && e.code === "REVISION_CONFLICT") {
          const cur = await api<ServerReview | null>(`/api/me/review?year=${year}`, { token });
          if (!cur) {
            // 서버 초안이 삭제된 경우: 새 초안으로 저장
            work = { ...work, reviewId: null, serverRevision: null };
            saved = await api<ServerReview>("/api/me/review", { method: "PUT", token, body: draftToServerInput(work) });
          } else throw e;
        } else throw e;
      }
      const localRev = work.localRevision;
      setDraft((d) => ({
        ...d,
        ownerUid: u,
        items: d.localRevision === localRev ? work.items : d.items,
        reviewId: saved.reviewId,
        serverRevision: saved.revision,
      }));
      // 4) 공개 (멱등)
      token = await getToken();
      const pub = await api<{ reviewId: string; publishedAt: string }>(`/api/me/review/${saved.reviewId}/publish`, {
        method: "POST",
        token,
        body: { consent: true, revision: saved.revision },
      });
      setDraft((d) => ({ ...d, publishedLocalRevision: localRev, publishedAt: pub.publishedAt }));
      return { reviewId: pub.reviewId };
    },
    [config.mode, draft, ensureAuth, getToken, localImages, year],
  );

  const unpublish = useCallback(
    async (reviewId: string) => {
      if (config.mode === "demo") {
        writeDemoPosts(readDemoPosts().filter((p) => p.reviewId !== reviewId));
      } else {
        const token = await getToken();
        await api(`/api/me/review/${reviewId}/unpublish`, { method: "POST", token });
      }
      setDraft((d) => (d.reviewId === reviewId ? { ...d, publishedLocalRevision: null, publishedAt: null } : d));
    },
    [config.mode, getToken],
  );

  const deleteReview = useCallback(
    async (reviewId: string) => {
      if (config.mode === "demo") {
        writeDemoPosts(readDemoPosts().filter((p) => p.reviewId !== reviewId));
      } else {
        const token = await getToken();
        await api(`/api/me/review/${reviewId}`, { method: "DELETE", token });
      }
      // 이 기기의 작성 내용은 남기되 서버 결산과의 연결은 끊는다
      setDraft((d) =>
        d.reviewId === reviewId
          ? {
              ...d,
              reviewId: null,
              serverRevision: null,
              publishedLocalRevision: null,
              publishedAt: null,
              items: d.items.map((it) => (it.status === "manual" ? { ...it, coverAssetId: null, uploadedFrom: null } : it)),
            }
          : d,
      );
    },
    [config.mode, getToken],
  );

  const value = useMemo<AppState>(
    () => ({
      config,
      hydrated,
      draft,
      saveStatus,
      authStatus,
      uid,
      localImages,
      missingImages,
      externalDraft,
      toast,
      update,
      ensureAuth,
      getToken,
      addLocalImage,
      releaseLocalImage,
      acceptExternal,
      keepMine,
      resetDraft,
      publish,
      unpublish,
      deleteReview,
      selectBookOnServer,
    }),
    [
      config,
      hydrated,
      draft,
      saveStatus,
      authStatus,
      uid,
      localImages,
      missingImages,
      externalDraft,
      toast,
      update,
      ensureAuth,
      getToken,
      addLocalImage,
      releaseLocalImage,
      acceptExternal,
      keepMine,
      resetDraft,
      publish,
      unpublish,
      deleteReview,
      selectBookOnServer,
    ],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-[100] flex justify-center px-4">
        {toastMsg && (
          <div className="pointer-events-auto max-w-md rounded-lg bg-ink px-4 py-3 text-sm text-white shadow-lg" data-testid="toast">
            {toastMsg}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}

async function shrinkToDataUrl(src: string): Promise<string> {
  const im = new Image();
  im.src = src;
  await im.decode();
  const r = Math.min(1, 360 / Math.max(im.width, im.height));
  const c = document.createElement("canvas");
  c.width = Math.round(im.width * r);
  c.height = Math.round(im.height * r);
  c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

export type { PublicSnapshot };
