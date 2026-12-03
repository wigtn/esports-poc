/** 화면에서 앱 API 부르기. 오류 코드는 콘솔에만 남기고 화면은 문구를 고른다 */
export async function api<T = unknown>(url: string, init?: { method?: string; body?: unknown }) {
  try {
    const r = await fetch(url, {
      method: init?.method ?? "GET",
      headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    const body = r.status === 204 ? null : await r.json().catch(() => null);
    if (!r.ok) console.info("[api]", url, r.status, body?.error?.code);
    return { ok: r.ok, status: r.status, body: body as T | null, error: (body as { error?: { code?: string } } | null)?.error?.code };
  } catch (e) {
    console.info("[api]", url, e);
    return { ok: false, status: 0, body: null as T | null, error: "NETWORK" };
  }
}

export const todayKst = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

/** "11/19" */
export const shortDate = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};
/** "15:10" (한국 시간) */
export const hhmm = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(11, 16);

/** 이름 뒤 조사 이/가 (03 공통 규칙: 받침, 영문은 끝 글자 L·M·N이면 받침) */
export function iGa(name: string) {
  const last = name.trim().slice(-1);
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 ? "이" : "가";
  return /[lmn]/i.test(last) ? "이" : "가";
}
