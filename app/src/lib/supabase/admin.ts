import { createClient } from "@supabase/supabase-js";

/**
 * 서버 전용 키로 붙는 클라이언트(RLS를 넘는다). 정답을 서버가 판정한 퀴즈 기록, 초대처럼
 * 사용자가 직접 쓰면 안 되는 일에만 쓴다. 부르기 전에 반드시 서버에서 권한을 확인한다.
 */
export function supabaseAdmin() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
