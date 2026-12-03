/** 초대 (FR-024, §4.5 ①②): 초대 행과 로그인 계정·profiles를 함께 만든다. 하나라도 실패하면 모두 되돌린다 */
import { adminGuard } from "@/lib/adminApi";
import { fail, readJson } from "@/lib/api";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ["player", "coach", "admin"] as const;

export async function POST(req: Request) {
  const g = await adminGuard(req);
  if (g.res) return g.res;
  const b = await readJson(req);
  const email = typeof b?.email === "string" ? b.email.trim().toLowerCase() : "";
  const name = typeof b?.name === "string" ? b.name.trim() : "";
  const role = ROLES.find((r) => r === b?.role);
  if (!EMAIL.test(email) || email.length > 254) return fail(422, "BAD_EMAIL");
  if (name.length < 1 || name.length > 20) return fail(422, "BAD_NAME");
  if (!role) return fail(422, "BAD_ROLE");

  const { data: exists } = await g.admin.from("profiles").select("user_id").eq("email", email).maybeSingle();
  if (exists) return fail(409, "ALREADY_INVITED");

  const { data: created, error: e1 } = await g.admin.auth.admin.createUser({ email, email_confirm: true });
  let uid = created?.user?.id;
  let made = !!uid;
  if (!uid) {
    // 로그인 계정만 남고 profiles가 없는 경우(이전 초대가 중간에 실패): 그 계정을 다시 쓴다
    const { data: list } = await g.admin.auth.admin.listUsers({ perPage: 1000 });
    uid = list?.users.find((u) => u.email?.toLowerCase() === email)?.id;
    made = false;
    if (!uid) return fail(500, "CREATE_FAILED", e1?.message);
  }

  const { error: e2 } = await g.admin.from("profiles").insert({ user_id: uid, email, name, role });
  if (!e2) {
    await g.admin.from("invites").delete().eq("email", email); // 지난 초대 기록이 남아 있으면 새로
    const { error: e3 } = await g.admin.from("invites").insert({ email, name, role, invited_by: g.me.id });
    if (!e3) return Response.json({ id: uid, email, role }, { status: 201 });
  }
  if (made) {
    const { error: e4 } = await g.admin.auth.admin.deleteUser(uid); // profiles는 함께 지워진다
    if (e4) console.error("[invites] rollback", e4.message);
  } else await g.admin.from("profiles").delete().eq("user_id", uid);
  return fail(500, "CREATE_FAILED");
}
