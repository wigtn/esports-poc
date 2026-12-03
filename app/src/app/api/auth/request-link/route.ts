/** 로그인 링크 요청 (§5.1). 초대된 활성 계정에만 보내고, 같은 이메일로 10분에 3회까지 */
import { fail, readJson, sameOrigin } from "@/lib/api";
import { safeNext } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "BAD_ORIGIN");
  const body = await readJson(req);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 254) return fail(422, "BAD_EMAIL");
  const admin = supabaseAdmin();
  if (!admin) return fail(503, "NOT_CONFIGURED");

  const { data: p } = await admin.from("profiles").select("revoked_at").eq("email", email).maybeSingle();
  if (!p || p.revoked_at) return fail(422, "NOT_INVITED");

  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count } = await admin.from("auth_link_requests").select("id", { count: "exact", head: true }).eq("email", email).gte("requested_at", since);
  if ((count ?? 0) >= 3) return fail(429, "RATE_LIMITED");
  await admin.from("auth_link_requests").insert({ email });

  const sb = await supabaseServer();
  // 메일 템플릿의 링크는 {{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email 로 만든다(SMTP 연결 때 설정)
  const next = safeNext(typeof body?.next === "string" ? body.next : null);
  const redirectTo = `${new URL(req.url).origin}/auth/confirm?next=${encodeURIComponent(next)}`;
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } });
  if (error) {
    console.error("[request-link]", error.message);
    return fail(502, "SEND_FAILED");
  }
  return new Response(null, { status: 204 });
}
