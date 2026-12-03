/**
 * 활성 데이터 읽기 계층 (FR-018, 05 T005)
 * 1) versionId만 먼저 묻고  2) IndexedDB에 같은 versionId가 있으면 그것을 쓰고
 * 3) 없으면 8개를 받아 같은 zod 정의로 검사한 뒤 저장한다.
 */
import { get, set, del } from "idb-keyval";
import { validateFiles, type Issue } from "./validate";
import type { AnalysisData, FileName } from "./schema";

export type ActiveState =
  | { status: "loading" }
  | { status: "empty" }
  | { status: "error"; kind: "network" | "schema"; issues?: Issue[] }
  | { status: "success"; versionId: string; data: AnalysisData; fromCache: boolean };

const CACHE_KEY = "ulsan.active";

type Cached = { versionId: string; files: Record<FileName, unknown> };

/** IndexedDB가 막히거나 응답하지 않아도 화면은 뜬다 (사생활 보호 창, 일부 브라우저 설정) */
const withTimeout = <T,>(p: Promise<T>, ms = 800): Promise<T | undefined> =>
  Promise.race([p.catch(() => undefined), new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);

const safeGet = () => withTimeout(get<Cached>(CACHE_KEY));

export async function loadActiveData(fetchImpl: typeof fetch = fetch): Promise<ActiveState> {
  let versionId: string | null;
  try {
    const head = await fetchImpl("/api/data/active?head=1", { cache: "no-store" });
    if (head.status === 404) return { status: "empty" };
    if (!head.ok) throw new Error(String(head.status));
    versionId = ((await head.json()) as { versionId: string | null }).versionId;
  } catch {
    return { status: "error", kind: "network" };
  }
  if (!versionId) return { status: "empty" };

  const cached = await safeGet();
  if (cached?.versionId === versionId) {
    const r = validateFiles(cached.files);
    if (r.ok) return { status: "success", versionId, data: r.data, fromCache: true };
    await withTimeout(del(CACHE_KEY));
  }

  let body: Cached;
  try {
    const res = await fetchImpl("/api/data/active", { cache: "no-store" });
    if (res.status === 404) return { status: "empty" };
    if (!res.ok) throw new Error(String(res.status));
    const j = (await res.json()) as { versionId: string; files?: Record<FileName, unknown>; urls?: Record<FileName, string> };
    if (j.files) body = { versionId: j.versionId, files: j.files };
    else {
      // 저장소 버전: 서명 URL로 8개를 바로 받는다
      const entries = await Promise.all(
        Object.entries(j.urls ?? {}).map(async ([n, u]) => {
          const r = await fetchImpl(u, { cache: "no-store" });
          if (!r.ok) throw new Error(`${n} ${r.status}`);
          return [n, await r.json()] as const;
        }),
      );
      body = { versionId: j.versionId, files: Object.fromEntries(entries) as Record<FileName, unknown> };
    }
  } catch {
    return { status: "error", kind: "network" };
  }
  const r = validateFiles(body.files);
  if (!r.ok) return { status: "error", kind: "schema", issues: r.issues };
  void withTimeout(set(CACHE_KEY, body));
  return { status: "success", versionId: body.versionId, data: r.data, fromCache: false };
}

/** 로그아웃·접근 해제 때 브라우저에 남은 분석 데이터를 지운다 (§4.5) */
export const clearActiveCache = () => withTimeout(del(CACHE_KEY));
