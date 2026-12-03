// 개발용 시험 계정 3개 만들기 (player|coach|admin@ulsan.test). 전달 전에 지운다: supabase/DEV-ACCOUNTS.md
// 실행: node --env-file=.env.local scripts/seed-dev-accounts.mjs
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, DEV_TEST_PASSWORD: password } = process.env;
if (!url || !key || !password) { console.error(".env.local에 주소, 서버 전용 키, DEV_TEST_PASSWORD가 필요합니다."); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false } });
const NAMES = { player: "시험 선수", coach: "시험 코치", admin: "시험 관리자" };

for (const role of Object.keys(NAMES)) {
  const email = `${role}@ulsan.test`;
  const { data: have } = await sb.from("profiles").select("user_id").eq("email", email).maybeSingle();
  if (have) { console.log(`${email}: 이미 있음`); continue; }
  const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) { console.error(`${email}: ${error.message}`); continue; }
  const { error: e2 } = await sb.from("profiles").insert({ user_id: data.user.id, email, name: NAMES[role], role });
  console.log(`${email}: ${e2 ? e2.message : "만듦"}`);
}
