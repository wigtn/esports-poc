import { supabaseServer } from "./supabase/server";

export async function memoEnabled(): Promise<boolean> {
  const sb = await supabaseServer();
  const { data } = await sb.from("app_settings").select("memo_enabled").eq("id", 1).maybeSingle();
  return data?.memo_enabled === true;
}
