/** 재생 오류 기록 (FR-023). 관리자 화면에서 영상별로 묶어 본다 */
import { activeData } from "@/data/server";
import { fail, guard, readJson } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(req: Request) {
  const g = await guard(req);
  if (g.res) return g.res;
  const b = await readJson(req);
  const clipId = typeof b?.clipId === "string" ? b.clipId : "";
  const videoKey = typeof b?.videoKey === "string" ? b.videoKey : "";
  const code = typeof b?.code === "number" && Number.isInteger(b.code) ? b.code : NaN;
  if (!clipId || !videoKey || Number.isNaN(code)) return fail(422, "BAD_BODY");
  const d = await activeData();
  const sb = await supabaseServer();
  const { error } = await sb.from("playback_errors").insert({ user_id: g.me.id, clip_id: clipId, video_key: videoKey, code, data_version: d?.meta.data_version ?? "unknown" });
  if (error) return fail(500, "DB");
  return new Response(null, { status: 204 });
}
