/**
 * 개발용 시험 계정 로그인. DEV_LOGIN=1 이고 개발 중이거나 Vercel 미리보기 주소일 때만 열린다.
 * 실제 로그인은 메일 링크·코드뿐이다(비밀번호 없음). 전달 전에 시험 계정과 함께 지운다.
 */
import { fail, readJson, sameOrigin } from "@/lib/api";
import { devLoginOn, devRoles, safeNext } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(req: Request) {
  if (!devLoginOn()) return fail(404, "NOT_FOUND");
  if (!sameOrigin(req)) return fail(403, "BAD_ORIGIN");
  const body = await readJson(req);
  const role = body?.role;
  if (!devRoles().includes(role as "player")) return fail(422, "BAD_ROLE");
  const password = process.env.DEV_TEST_PASSWORD;
  if (!password) return fail(503, "NOT_CONFIGURED");
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword({ email: `${role}@ulsan.test`, password });
  if (error) {
    console.error("[dev-login]", error.message);
    return fail(401, "LOGIN_FAILED");
  }
  return new Response(null, { status: 204 });
}

/** 화면 캡처용: GET으로 들어가 바로 next로 보낸다 (개발 전용, 시험 계정만) */
export async function GET(req: Request) {
  if (!devLoginOn()) return fail(404, "NOT_FOUND");
  const url = new URL(req.url);
  const role = url.searchParams.get("role");
  const password = process.env.DEV_TEST_PASSWORD;
  if (!devRoles().includes(role as "player") || !password) return fail(422, "BAD_ROLE");
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword({ email: `${role}@ulsan.test`, password });
  if (error) return fail(401, "LOGIN_FAILED");
  return Response.redirect(new URL(safeNext(url.searchParams.get("next")), url.origin), 303);
}
