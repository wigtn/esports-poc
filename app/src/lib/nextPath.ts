/** 로그인 뒤 돌아갈 주소: 앱 안 경로만 받는다 (§4.5) */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(next)) return "/";
  // 브라우저처럼 해석해 봐서 앱 밖으로 나가면 버린다 (예: "/\t/evil.com"은 탭이 지워져 //evil.com이 된다)
  const base = "https://app.invalid";
  try {
    const u = new URL(next, base);
    if (u.origin !== base) return "/";
    return u.pathname + u.search + u.hash;
  } catch {
    return "/";
  }
}
