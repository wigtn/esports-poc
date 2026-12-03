import { supabaseAdmin } from "./supabase/admin";

/** 첫 로그인이면 초대 수락 시각을 채운다 (§4.5 ③) */
export async function markInviteAccepted(email: string) {
  const admin = supabaseAdmin();
  if (!admin) return;
  await admin.from("invites").update({ accepted_at: new Date().toISOString() }).eq("email", email.toLowerCase()).is("accepted_at", null);
}
