/** 버전 기록과 새 버전 검사·등록 (FR-020, FR-021) */
import { FILE_NAMES, type FileName } from "@/data/schema";
import { validateFiles } from "@/data/validate";
import { adminGuard } from "@/lib/adminApi";
import { fail, readJson } from "@/lib/api";
import { nameMap } from "@/lib/names";
import { removeVersionFiles } from "@/lib/storageCleanup";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const MAX_FILE = 10 * 1024 * 1024;
const MAX_ALL = 30 * 1024 * 1024;

type ReportRow = { file: string; result: "ok" | "error" | "warning"; stage?: "format" | "reference"; path?: string; message?: string; count?: number };

export async function GET(req: Request) {
  const g = await adminGuard(req);
  if (g.res) return g.res;
  const { data, error } = await g.admin.from("data_versions").select("id, data_version, status, is_active, is_sample, uploaded_by, created_at, activated_at, note").order("created_at", { ascending: false }).limit(100);
  if (error) return fail(500, "DB");
  const name = await nameMap(await supabaseServer());
  return Response.json({
    items: data.map((r) => ({ versionId: r.id, version: r.data_version, status: r.status, isActive: r.is_active, isSample: r.is_sample, uploadedBy: name(r.uploaded_by), createdAt: r.created_at, activatedAt: r.activated_at, note: r.note })),
  });
}

export async function POST(req: Request) {
  const g = await adminGuard(req);
  if (g.res) return g.res;
  const b = await readJson(req);
  const uploadId = typeof b?.uploadId === "string" && /^u_[0-9a-f-]{36}$/.test(b.uploadId) ? b.uploadId : null;
  const note = typeof b?.note === "string" ? b.note.trim().slice(0, 60) || null : null;
  if (!uploadId) return fail(404, "UPLOAD_NOT_FOUND");
  const tmp = g.admin.storage.from("analysis-tmp");
  const removeTmp = () => tmp.remove(FILE_NAMES.map((n) => `${uploadId}/${n}`));

  // 임시 파일 받기 + 크기 확인
  const raw: Partial<Record<FileName, unknown>> = {};
  const counts: Partial<Record<FileName, number>> = {};
  const report: ReportRow[] = [];
  let total = 0;
  for (const n of FILE_NAMES) {
    const { data, error } = await tmp.download(`${uploadId}/${n}`);
    if (error || !data) {
      if (n === FILE_NAMES[0]) return fail(404, "UPLOAD_NOT_FOUND");
      report.push({ file: n, result: "error", stage: "format", message: "파일이 없습니다" });
      continue;
    }
    total += data.size;
    if (data.size > MAX_FILE) { report.push({ file: n, result: "error", stage: "format", message: `${(data.size / 1048576).toFixed(1)}MB입니다. 파일당 10MB까지` }); continue; }
    try {
      raw[n] = JSON.parse(await data.text());
      const v = raw[n] as Record<string, unknown>;
      const arr = Object.values(v ?? {}).find(Array.isArray) as unknown[] | undefined;
      counts[n] = arr?.length ?? 1;
    } catch {
      report.push({ file: n, result: "error", stage: "format", message: "JSON으로 읽을 수 없습니다" });
    }
  }
  if (total > MAX_ALL) report.push({ file: "(묶음)", result: "error", stage: "format", message: `합계 ${(total / 1048576).toFixed(1)}MB입니다. 8개 합계 30MB까지` });

  const meta = raw["meta.json"] as { schema_version?: unknown; data_version?: unknown; is_sample?: unknown } | undefined;
  if (meta && meta.schema_version !== 1) {
    await removeTmp();
    await g.admin.from("data_versions").insert({ data_version: typeof meta.data_version === "string" ? meta.data_version : "(알 수 없음)", status: "failed", is_sample: meta.is_sample === true, storage_prefix: "", report: [...report, { file: "meta.json", result: "error", stage: "format", path: "schema_version", message: "형식 버전 1이 아닙니다" }], note, uploaded_by: g.me.id });
    return Response.json({ error: { code: "UNSUPPORTED_SCHEMA", message: "이 앱은 형식 버전 1만 읽습니다. 앱을 먼저 바꿔야 합니다." }, report }, { status: 422 });
  }

  const v = report.some((r) => r.result === "error") ? null : validateFiles(raw);
  if (v) {
    for (const i of v.issues) report.push({ file: i.file, result: i.level === "error" ? "error" : "warning", stage: i.file === "(묶음)" || !i.where ? "reference" : "format", path: i.where, message: i.message });
  }
  const errors = report.filter((r) => r.result === "error");
  for (const n of FILE_NAMES) if (!report.some((r) => r.file === n && r.result === "error")) report.unshift({ file: n, result: "ok", count: counts[n] });
  const dataVersion = typeof meta?.data_version === "string" ? meta.data_version : "(알 수 없음)";

  if (errors.length || !v?.ok) {
    await removeTmp();
    // 실패도 기록에 남긴다(같은 버전 중복 검사는 통과한 것만)
    await g.admin.from("data_versions").insert({ data_version: dataVersion, status: "failed", is_sample: meta?.is_sample === true, storage_prefix: "", report, note, uploaded_by: g.me.id });
    return Response.json({ error: { code: "VALIDATION_FAILED", message: `${new Set(errors.map((e) => e.file)).size}개 파일에 오류가 있습니다.` }, report }, { status: 422 });
  }

  const { data: dup } = await g.admin.from("data_versions").select("id").eq("data_version", dataVersion).eq("status", "validated").maybeSingle();
  if (dup) {
    await removeTmp();
    return fail(409, "DUPLICATE_VERSION", `검사를 통과한 v${dataVersion}이 이미 있습니다. meta.json의 data_version을 올리세요.`);
  }

  // 통과: 정식 경로로 옮기고 등록
  const id = crypto.randomUUID();
  const prefix = `${id}/`;
  for (const n of FILE_NAMES) {
    const body = new Blob([JSON.stringify(raw[n])], { type: "application/json" });
    const { error } = await g.admin.storage.from("analysis").upload(`${prefix}${n}`, body, { contentType: "application/json", upsert: false });
    if (error) {
      // 옮기다 실패: 옮긴 것과 임시 파일을 지우고 실패로 남긴다
      await removeVersionFiles(g.admin, prefix, FILE_NAMES);
      await removeTmp();
      await g.admin.from("data_versions").insert({ data_version: dataVersion, status: "failed", is_sample: meta?.is_sample === true, storage_prefix: "", report: [...report, { file: n, result: "error", stage: "format", message: "저장소로 옮기지 못했습니다" }], note, uploaded_by: g.me.id });
      return fail(500, "STORAGE", error.message);
    }
  }
  await removeTmp();
  const { error } = await g.admin.from("data_versions").insert({ id, data_version: dataVersion, status: "validated", is_sample: meta?.is_sample === true, storage_prefix: prefix, report, note, uploaded_by: g.me.id });
  if (error) {
    await removeVersionFiles(g.admin, prefix, FILE_NAMES);
    return fail(error.code === "23505" ? 409 : 500, error.code === "23505" ? "DUPLICATE_VERSION" : "DB");
  }
  return Response.json({ versionId: id, version: dataVersion, status: "validated", report }, { status: 201 });
}
