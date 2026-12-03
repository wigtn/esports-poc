/** 앱 설정: 메모 켜기·끄기 (FR-012) */
import { fail, guard, readJson } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const g = await guard(req, ["admin"]);
  if (g.res) return g.res;
  const sb = await supabaseServer();
  const { data, error } = await sb.from("app_settings").select("memo_enabled").eq("id", 1).maybeSingle();
  if (error || !data) return fail(500, "DB");
  return Response.json({ memoEnabled: data.memo_enabled === true });
}

export async function PATCH(req: Request) {
  const g = await guard(req, ["admin"]);
  if (g.res) return g.res;
  const b = await readJson(req);
  if (typeof b?.memoEnabled !== "boolean") return fail(422, "BAD_BODY");
  const sb = await supabaseServer();
  const { data, error } = await sb.from("app_settings").update({ memo_enabled: b.memoEnabled }).eq("id", 1).select("memo_enabled").maybeSingle();
  if (error || !data) return fail(500, "DB");
  return Response.json({ memoEnabled: data.memo_enabled });
}
