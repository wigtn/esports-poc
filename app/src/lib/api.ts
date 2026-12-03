import { getMe, type Me, type Role } from "./auth";

/** 화면에는 오류 코드를 보이지 않는다. code는 화면이 문구를 고르는 데만 쓴다 */
export const fail = (status: number, code: string, message = "") => Response.json({ error: { code, message } }, { status });

/** 상태를 바꾸는 요청은 Origin이 앱 주소와 같아야 한다 (§4.5 CSRF) */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  return origin === new URL(req.url).origin;
}

type Guard = { me: Me; res?: undefined } | { me?: undefined; res: Response };

export async function guard(req: Request, roles?: Role[]): Promise<Guard> {
  if (req.method !== "GET" && !sameOrigin(req)) return { res: fail(403, "BAD_ORIGIN") };
  const me = await getMe();
  if (!me) return { res: fail(401, "UNAUTHENTICATED") };
  if (roles && !roles.includes(me.role)) return { res: fail(403, "FORBIDDEN") };
  return { me };
}

export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = await req.json();
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 한국 시간 오늘 날짜 YYYY-MM-DD */
export const todayKst = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
export const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
