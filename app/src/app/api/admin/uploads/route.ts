/** 업로드 준비 (§5.1). 파일은 서버를 거치지 않고 브라우저가 임시 경로로 바로 올린다(본문 한도 4.5MB) */
import { FILE_NAMES } from "@/data/schema";
import { adminGuard } from "@/lib/adminApi";
import { fail, readJson } from "@/lib/api";
import { cleanupTmp } from "@/lib/storageCleanup";

export async function POST(req: Request) {
  const g = await adminGuard(req);
  if (g.res) return g.res;
  const b = await readJson(req);
  const names = Array.isArray(b?.files) ? (b.files as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const missing = FILE_NAMES.filter((n) => !names.includes(n));
  if (missing.length || names.length !== FILE_NAMES.length) return fail(422, "MISSING_FILES", missing.join(", "));
  await cleanupTmp(g.admin).catch((e) => console.error("[uploads] cleanup", e));
  const uploadId = `u_${crypto.randomUUID()}`;
  const urls: Record<string, string> = {};
  for (const n of FILE_NAMES) {
    const { data, error } = await g.admin.storage.from("analysis-tmp").createSignedUploadUrl(`${uploadId}/${n}`);
    if (error || !data) return fail(500, "STORAGE", error?.message);
    urls[n] = data.signedUrl;
  }
  return Response.json({ uploadId, urls, expiresInSec: 600 }, { status: 201 });
}
