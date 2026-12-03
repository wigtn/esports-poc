/**
 * 활성 데이터 (§5.1). ?head=1 이면 versionId만(새 데이터 알림·저장본 확인용).
 * 저장소 버전은 5분짜리 서명 URL을 주고 브라우저가 직접 받는다. 샘플(개발)은 본문에 담는다.
 * 비로그인 열람은 어디에도 허용하지 않는다(FR-019).
 */
import { activeSource, readSampleFiles, signedUrls } from "@/data/server";
import { fail, guard } from "@/lib/api";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(req: Request) {
  const g = await guard(req);
  if (g.res) return g.res;
  const src = await activeSource();
  if (src.kind === "none") return fail(404, "NO_ACTIVE_VERSION");
  if (new URL(req.url).searchParams.get("head") === "1") {
    return Response.json({ versionId: src.versionId, version: src.version }, { headers: NO_STORE });
  }
  if (src.kind === "sample") return Response.json({ versionId: src.versionId, files: await readSampleFiles() }, { headers: NO_STORE });
  const urls = await signedUrls(src.prefix);
  if (!urls) return fail(503, "STORAGE_UNAVAILABLE");
  return Response.json({ versionId: src.versionId, version: src.version, urls, expiresInSec: 300 }, { headers: NO_STORE });
}
