import { fail, guard } from "./api";
import { supabaseAdmin } from "./supabase/admin";

/** 관리자 API 공통: 역할 확인 + 서버 전용 키 */
export async function adminGuard(req: Request) {
  const g = await guard(req, ["admin"]);
  if (g.res) return { res: g.res } as const;
  const admin = supabaseAdmin();
  if (!admin) return { res: fail(503, "NOT_CONFIGURED", "서버 전용 키(SUPABASE_SECRET_KEY)가 없습니다") } as const;
  return { me: g.me, admin } as const;
}
