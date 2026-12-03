/** 메모 고치기·지우기: 작성자 coach 또는 admin (RLS가 다시 확인) */
import { activeData } from "@/data/server";
import { fail, guard, readJson } from "@/lib/api";
import { nameMap } from "@/lib/names";
import { memoEnabled } from "@/lib/settings";
import { supabaseServer } from "@/lib/supabase/server";
import { toItem } from "@/lib/memos";

type Ctx = { params: Promise<{ id: string }> };

async function own(id: string, meId: string, admin: boolean) {
  const sb = await supabaseServer();
  const { data } = await sb.from("memos").select("author_id").eq("id", id).maybeSingle();
  if (!data) return { sb, res: fail(404, "NOT_FOUND") };
  if (!admin && data.author_id !== meId) return { sb, res: fail(403, "NOT_YOURS") };
  return { sb };
}

export async function PATCH(req: Request, { params }: Ctx) {
  const g = await guard(req, ["coach", "admin"]);
  if (g.res) return g.res;
  if (g.me.role !== "admin" && !(await memoEnabled())) return fail(403, "MEMO_DISABLED");
  const { id } = await params;
  const b = await readJson(req);
  const body = typeof b?.body === "string" ? b.body.trim() : "";
  if (body.length < 1 || body.length > 1000) return fail(422, "BAD_BODY");
  const o = await own(id, g.me.id, g.me.role === "admin");
  if (o.res) return o.res;
  const { data, error } = await o.sb.from("memos").update({ body }).eq("id", id).select("*").maybeSingle();
  if (error || !data) return fail(error ? 500 : 403, "DB");
  return Response.json(await toItem(data, g.me.id, await nameMap(o.sb), await activeData()));
}

export async function DELETE(req: Request, { params }: Ctx) {
  const g = await guard(req, ["coach", "admin"]);
  if (g.res) return g.res;
  if (g.me.role !== "admin" && !(await memoEnabled())) return fail(403, "MEMO_DISABLED");
  const { id } = await params;
  const o = await own(id, g.me.id, g.me.role === "admin");
  if (o.res) return o.res;
  const { error, count } = await o.sb.from("memos").delete({ count: "exact" }).eq("id", id);
  if (error || !count) return fail(error ? 500 : 403, "DB");
  return new Response(null, { status: 204 });
}
