/** 재생 오류가 많은 영상 (FR-023): 영상·오류 번호별 묶음, 많은 순 */
import { fail, guard } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const g = await guard(req, ["admin"]);
  if (g.res) return g.res;
  const days = Number(new URL(req.url).searchParams.get("days") ?? 7);
  if (!Number.isInteger(days) || days < 1 || days > 90) return fail(422, "BAD_DAYS");
  const sb = await supabaseServer();
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const { data, error } = await sb.from("playback_errors").select("video_key, code, created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(50000);
  if (error) return fail(500, "DB");
  const m = new Map<string, { videoKey: string; code: number; count: number; lastAt: string }>();
  for (const r of data) {
    const k = `${r.video_key}|${r.code}`;
    const x = m.get(k) ?? { videoKey: r.video_key, code: r.code, count: 0, lastAt: r.created_at };
    x.count++;
    if (r.created_at > x.lastAt) x.lastAt = r.created_at;
    m.set(k, x);
  }
  return Response.json({ items: [...m.values()].sort((a, b) => b.count - a.count) });
}
