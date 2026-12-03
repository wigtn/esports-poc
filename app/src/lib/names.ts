import type { SupabaseClient } from "@supabase/supabase-js";

/** 작성자·체크한 사람 이름표. 지워진 계정은 "삭제된 사용자" */
export async function nameMap(sb: SupabaseClient) {
  const { data } = await sb.rpc("member_names");
  const m = new Map<string, string>((data ?? []).map((r: { user_id: string; name: string }) => [r.user_id, r.name]));
  return (id: string | null) => (id ? m.get(id) ?? "삭제된 사용자" : null);
}
