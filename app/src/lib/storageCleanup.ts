import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * 임시 업로드 정리 (§5.1: 검사 실패 즉시, 아니면 1시간 뒤).
 * 관리자가 업로드를 시작할 때마다 1시간 지난 임시 폴더를 지운다(브라우저가 중간에 닫혀 남은 것 포함).
 */
export async function cleanupTmp(admin: SupabaseClient) {
  const tmp = admin.storage.from("analysis-tmp");
  const { data: dirs } = await tmp.list("", { limit: 1000 });
  const cutoff = Date.now() - 3600_000;
  for (const d of dirs ?? []) {
    if (!d.name.startsWith("u_")) continue;
    const { data: files } = await tmp.list(d.name, { limit: 100 });
    const old = (files ?? []).every((f) => !f.created_at || Date.parse(f.created_at) < cutoff);
    if (old) await tmp.remove((files ?? []).map((f) => `${d.name}/${f.name}`));
  }
}

export async function removeVersionFiles(admin: SupabaseClient, prefix: string, names: readonly string[]) {
  await admin.storage.from("analysis").remove(names.map((n) => `${prefix}${n}`));
}
