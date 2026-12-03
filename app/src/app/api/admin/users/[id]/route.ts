/** 역할 변경·접근 해제·다시 허용 (FR-024). 관리자는 한 명 이상 남긴다 */
import { adminGuard } from "@/lib/adminApi";
import { fail, readJson } from "@/lib/api";

const ROLES = ["player", "coach", "admin"] as const;

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await adminGuard(req);
  if (g.res) return g.res;
  const { id } = await params;
  const b = await readJson(req);
  const { data: p } = await g.admin.from("profiles").select("role, revoked_at").eq("user_id", id).maybeSingle();
  if (!p) return fail(404, "NOT_FOUND");

  const role = ROLES.find((r) => r === b?.role);
  const revoked = typeof b?.revoked === "boolean" ? b.revoked : undefined;
  if (!role && revoked === undefined) return fail(422, "BAD_BODY");
  if (revoked === true && id === g.me.id) return fail(422, "SELF_REVOKE");

  // 마지막 관리자를 잃는 변경은 막는다
  const losesAdmin = p.role === "admin" && !p.revoked_at && ((role && role !== "admin") || revoked === true);
  if (losesAdmin) {
    const { count } = await g.admin.from("profiles").select("user_id", { count: "exact", head: true }).eq("role", "admin").is("revoked_at", null);
    if ((count ?? 0) <= 1) return fail(409, "LAST_ADMIN");
  }

  const patch: Record<string, unknown> = {};
  if (role) patch.role = role;
  if (revoked === true) patch.revoked_at = new Date().toISOString();
  if (revoked === false) patch.revoked_at = null;

  // 다시 허용: 로그인 계정 막음을 먼저 풀어야 "되살렸는데 로그인이 안 되는" 상태가 안 생긴다
  if (revoked === false) {
    const { error } = await g.admin.auth.admin.updateUserById(id, { ban_duration: "none" });
    if (error) return fail(500, "AUTH", error.message);
  }
  const { error } = await g.admin.from("profiles").update(patch).eq("user_id", id);
  // 마지막 관리자는 DB 트리거가 한 번 더 막는다(동시에 서로를 내리는 경우)
  if (error) return error.code === "PT409" ? fail(409, "LAST_ADMIN") : fail(500, "DB");

  // 접근 해제: 앱은 요청마다 revoked_at을 보므로 여기서 이미 막힌다. 로그인 계정도 막아 세션 갱신을 끊는다
  if (revoked === true) {
    const { error: e2 } = await g.admin.auth.admin.updateUserById(id, { ban_duration: "876000h" });
    if (e2) console.error("[users] ban", e2.message);
  }
  return Response.json({ id, ...patch });
}
