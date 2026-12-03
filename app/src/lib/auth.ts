import { supabaseServer } from "./supabase/server";

export type Role = "player" | "coach" | "admin";
export type Me = { id: string; name: string; role: Role };

/** 로그인한 사람. 세션이 없거나 접근 해제됐으면 null */
export async function getMe(): Promise<Me | null> {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return null;
  const { data: p } = await sb.from("profiles").select("name, role, revoked_at").eq("user_id", uid).maybeSingle();
  if (!p || p.revoked_at) return null;
  return { id: uid, name: p.name as string, role: p.role as Role };
}

export { safeNext } from "./nextPath";

/** 세션은 있는데 앱 사용자가 아닌 경우(접근 해제, 계정만 남음)를 가린다 */
export async function sessionState(): Promise<{ me: Me | null; hasSession: boolean }> {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getClaims();
  if (!data?.claims?.sub) return { me: null, hasSession: false };
  return { me: await getMe(), hasSession: true };
}

/** 개발용 시험 계정 로그인이 열려 있는지. 개발 중이거나 Vercel 미리보기 주소(본인만 열 수 있게 보호됨)일 때만. 운영 주소에서는 항상 꺼진다 */
export const devLoginOn = () =>
  process.env.DEV_LOGIN === "1" &&
  (process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "preview" || process.env.GUEST_LOGIN === "1");

/**
 * 시험 계정으로 들어갈 수 있는 역할. Vercel에 올린 주소(미리보기·운영)는 남에게 보여 주는 용도라 선수(둘러보기)만 연다.
 * 운영 주소는 GUEST_LOGIN=1일 때만 열리며, 12/8 전달 전에 GUEST_LOGIN·DEV_LOGIN을 운영 환경에서 지운다
 */
export const devRoles = (): ("player" | "coach" | "admin")[] =>
  !devLoginOn() ? [] : process.env.VERCEL_ENV ? ["player"] : ["player", "coach", "admin"];
