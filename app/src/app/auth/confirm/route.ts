/** 메일 링크로 돌아오는 곳. 다른 기기에서 열어도 되게 token_hash를 서버에서 확인한다 (§4.5) */
import { NextResponse } from "next/server";
import { safeNext } from "@/lib/auth";
import { markInviteAccepted } from "@/lib/invite";
import { supabaseServer } from "@/lib/supabase/server";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tokenHash = url.searchParams.get("token_hash");
  const next = safeNext(url.searchParams.get("next"));
  if (tokenHash) {
    const sb = await supabaseServer();
    const { data, error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
    if (!error) {
      if (data.user?.email) await markInviteAccepted(data.user.email);
      return NextResponse.redirect(new URL(next, url.origin));
    }
  }
  return NextResponse.redirect(new URL(`/login?error=expired&next=${encodeURIComponent(next)}`, url.origin));
}
