/**
 * 서버에서 활성 데이터 읽기 (FR-018, FR-021)
 * - 활성 버전이 있으면 Storage `analysis/{versionId}/*.json` (비공개, 서버 전용 키로만 읽음)
 * - 없고 개발 중이면 fixtures/sample (운영에서는 ALLOW_SAMPLE=1일 때만)
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FILE_NAMES, type AnalysisData, type FileName } from "./schema";
import { validateFiles } from "./validate";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

const DIR = join(process.cwd(), "fixtures", "sample");
export const BUCKET = "analysis";

export type ActiveSource =
  | { kind: "db"; versionId: string; version: string; prefix: string }
  | { kind: "sample"; versionId: string; version: string }
  | { kind: "none" };

const sampleAllowed = () => process.env.NODE_ENV !== "production" || process.env.ALLOW_SAMPLE === "1";

export async function activeSource(): Promise<ActiveSource> {
  const sb = await supabaseServer();
  const { data } = await sb.from("data_versions").select("id, data_version, storage_prefix").eq("is_active", true).maybeSingle();
  if (data) return { kind: "db", versionId: data.id, version: data.data_version, prefix: data.storage_prefix };
  if (!sampleAllowed()) return { kind: "none" };
  const meta = JSON.parse(await readFile(join(DIR, "meta.json"), "utf8"));
  return { kind: "sample", versionId: `sample-${meta.data_version}-${meta.generated_at}`, version: meta.data_version };
}

export async function readSampleFiles() {
  return Object.fromEntries(
    await Promise.all(FILE_NAMES.map(async (n) => [n, JSON.parse(await readFile(join(DIR, n), "utf8"))] as const)),
  ) as Record<FileName, unknown>;
}

/** 저장소에서 8개 파일 읽기 (서버 전용 키 필요) */
export async function readStoredFiles(bucket: string, prefix: string): Promise<Record<FileName, unknown> | null> {
  const admin = supabaseAdmin();
  if (!admin) return null;
  const out: Partial<Record<FileName, unknown>> = {};
  for (const n of FILE_NAMES) {
    const { data, error } = await admin.storage.from(bucket).download(`${prefix}${n}`);
    if (error || !data) return null;
    out[n] = JSON.parse(await data.text());
  }
  return out as Record<FileName, unknown>;
}

/** 화면용: 활성 파일의 5분짜리 서명 URL (응답 본문 한도 4.5MB를 넘지 않게 파일은 브라우저가 직접 받는다) */
export async function signedUrls(prefix: string): Promise<Record<FileName, string> | null> {
  const admin = supabaseAdmin();
  if (!admin) return null;
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrls(FILE_NAMES.map((n) => `${prefix}${n}`), 300);
  if (error || !data) return null;
  return Object.fromEntries(FILE_NAMES.map((n, i) => [n, data[i]?.signedUrl ?? ""])) as Record<FileName, string>;
}

let cache: { versionId: string; data: AnalysisData } | null = null;

/** 퀴즈 판정·메모 키 확인처럼 서버가 데이터를 믿고 써야 하는 곳 */
export async function activeData(): Promise<AnalysisData | null> {
  const src = await activeSource();
  if (src.kind === "none") return null;
  if (cache?.versionId === src.versionId) return cache.data;
  const files = src.kind === "db" ? await readStoredFiles(BUCKET, src.prefix) : await readSampleFiles();
  if (!files) return null;
  const r = validateFiles(files);
  if (!r.ok) return null;
  cache = { versionId: src.versionId, data: r.data };
  return r.data;
}
