/** 활성화·되돌리기: DB 함수 하나로 한 트랜잭션 (§5.1) */
import { fail, guard } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req, ["admin"]);
  if (g.res) return g.res;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(404, "NOT_FOUND");
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("activate_data_version", { vid: id });
  if (error) return error.code === "PT404" ? fail(404, "NOT_FOUND") : error.code === "PT409" ? fail(409, "NOT_VALIDATED") : error.code === "42501" ? fail(403, "FORBIDDEN") : fail(500, "DB");
  return Response.json({ activeVersionId: id, previousVersionId: data ?? null });
}
