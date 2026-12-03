/** 메일의 6자리 코드로 로그인 (§5.1) */
import { fail, readJson, sameOrigin } from "@/lib/api";
import { safeNext } from "@/lib/auth";
import { markInviteAccepted } from "@/lib/invite";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "BAD_ORIGIN");
  const body = await readJson(req);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!email || !/^\d{6}$/.test(code)) return fail(422, "INVALID_CODE");
  const sb = await supabaseServer();
  const { error } = await sb.auth.verifyOtp({ email, token: code, type: "email" });
  // Supabase는 틀린 코드와 만료된 코드를 같은 오류(otp_expired)로 준다. 둘을 가를 수 없어 한 문구로 안내한다
  if (error) return fail(422, "INVALID_CODE");
  await markInviteAccepted(email);
  return Response.json({ next: safeNext(typeof body?.next === "string" ? body.next : null) });
}
