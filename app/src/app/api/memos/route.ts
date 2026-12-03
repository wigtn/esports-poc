/** 메모 (FR-012, §5.1). 메모가 꺼지면 player·coach는 403 MEMO_DISABLED */
import { activeData } from "@/data/server";
import { fail, guard, readJson } from "@/lib/api";
import { nameMap } from "@/lib/names";
import { memoEnabled } from "@/lib/settings";
import { supabaseServer } from "@/lib/supabase/server";
import { isStale, toItem, type MemoRow as Row } from "@/lib/memos";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const g = await guard(req);
  if (g.res) return g.res;
  if (g.me.role !== "admin" && !(await memoEnabled())) return fail(403, "MEMO_DISABLED");
  const sp = new URL(req.url).searchParams;
  const player = sp.get("player");
  const move = sp.get("move");
  if ((!player || !move) && g.me.role !== "admin") return fail(422, "MISSING_TARGET");
  const sb = await supabaseServer();
  let q = sb.from("memos").select("*").order("created_at", { ascending: false }).limit(500);
  if (player) q = q.eq("player_key", player);
  if (move) q = q.eq("move_key", move);
  const { data, error } = await q;
  if (error) return fail(500, "DB");
  const [name, d] = await Promise.all([nameMap(sb), activeData()]);
  return Response.json({ items: await Promise.all((data as Row[]).map((r) => toItem(r, g.me.id, name, d))) });
}

export async function POST(req: Request) {
  const g = await guard(req, ["coach", "admin"]);
  if (g.res) return g.res;
  if (!(await memoEnabled()) && g.me.role !== "admin") return fail(403, "MEMO_DISABLED");
  const b = await readJson(req);
  const body = typeof b?.body === "string" ? b.body.trim() : "";
  const targetType = b?.targetType === "clip" ? "clip" : b?.targetType === "move" ? "move" : null;
  const playerKey = typeof b?.playerKey === "string" ? b.playerKey : "";
  const moveKey = typeof b?.moveKey === "string" ? b.moveKey : "";
  const clipId = targetType === "clip" && typeof b?.clipId === "string" ? b.clipId : null;
  if (!targetType || body.length < 1 || body.length > 1000) return fail(422, "BAD_BODY");
  if (targetType === "clip" && !clipId) return fail(422, "BAD_TARGET");
  const d = await activeData();
  const clipOk = !clipId || d?.clips.some((c) => c.clip_id === clipId && c.player_key === playerKey && c.move_key === moveKey);
  if (!d || isStale(d, { player_key: playerKey, move_key: moveKey, clip_id: clipId }) || !clipOk) return fail(422, "UNKNOWN_TARGET");
  const sb = await supabaseServer();
  const { data, error } = await sb
    .from("memos")
    .insert({ target_type: targetType, player_key: playerKey, move_key: moveKey, clip_id: clipId, body, author_id: g.me.id, data_version: d.meta.data_version })
    .select("*")
    .single();
  if (error) return fail(error.code === "42501" ? 403 : 500, "DB");
  return Response.json(await toItem(data as Row, g.me.id, await nameMap(sb), d), { status: 201 });
}
