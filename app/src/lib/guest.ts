/**
 * 둘러보기 모드: Vercel에 올린 주소에서 시험 계정(둘러보기)이 켜져 있을 때.
 * 운영에서 GUEST_LOGIN·DEV_LOGIN을 지우면 자동으로 풀린다. 서버에서만 부른다
 * (연습 목록·퀴즈·함께 보기는 12/3에 앱에서 뺐다. 코드는 archive/removed-2026-12-03)
 */
export const guestMode = () =>
  !!process.env.VERCEL_ENV &&
  process.env.DEV_LOGIN === "1" &&
  (process.env.VERCEL_ENV === "preview" || process.env.GUEST_LOGIN === "1");
