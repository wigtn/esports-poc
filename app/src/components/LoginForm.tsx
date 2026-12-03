"use client";

/** 로그인 (03 화면: /login, FR-019). 메일 링크 또는 6자리 코드. 비밀번호 없음 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { clearActiveCache } from "@/data/activeData";

const MSG: Record<string, string> = {
  BAD_EMAIL: "이메일 형식이 아닙니다. 예: name@team.kr",
  NOT_INVITED: "초대 목록에 없는 이메일입니다. 관리자에게 초대를 요청하세요.",
  RATE_LIMITED: "10분 동안 3번까지 받을 수 있습니다. 잠시 뒤에 다시 받으세요.",
  INVALID_CODE: "코드가 맞지 않거나 만료되었습니다. 메일의 숫자 6자리를 다시 확인하거나 링크를 다시 받으세요.",
  CODE_EXPIRED: "코드가 만료되었습니다. 링크를 다시 받으세요.",
  expired: "링크가 만료되었습니다. 다시 받으세요.",
  server: "지금 메일을 보낼 수 없습니다. 잠시 뒤에 다시 시도하세요.",
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLE_LABEL = { player: "선수", coach: "코치", admin: "관리자" } as const;

async function post(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = r.status === 204 ? null : await r.json().catch(() => null);
  return { ok: r.ok, status: r.status, body: j as { error?: { code?: string }; next?: string } | null };
}

export function LoginForm({ next, expired, devRoles }: { next: string; expired: boolean; devRoles: (keyof typeof ROLE_LABEL)[] }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<"" | "send" | "verify" | "dev">("");
  const [err, setErr] = useState(expired ? MSG.expired : "");
  const [wait, setWait] = useState(0);

  // 로그인 화면에 오면 브라우저에 남은 분석 데이터를 지운다 (로그아웃·접근 해제, §4.5)
  useEffect(() => { void clearActiveCache(); }, []);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const go = (to: string) => {
    window.location.href = to; // 세션 쿠키를 새로 읽게 전체 이동
  };

  const send = async () => {
    setBusy("send");
    setErr("");
    const r = await post("/api/auth/request-link", { email, next });
    setBusy("");
    if (r.ok) {
      setSent(true);
      setWait(60);
    } else setErr(MSG[r.body?.error?.code ?? ""] ?? MSG.server);
  };

  const verify = async () => {
    setBusy("verify");
    setErr("");
    const r = await post("/api/auth/verify-code", { email, code, next });
    setBusy("");
    if (r.ok) go(r.body?.next ?? "/");
    else setErr(MSG[r.body?.error?.code ?? ""] ?? MSG.server);
  };

  const dev = async (role: keyof typeof ROLE_LABEL) => {
    setBusy("dev");
    setErr("");
    const r = await post("/api/auth/dev-login", { role });
    setBusy("");
    if (r.ok) go(next);
    else setErr("시험 계정으로 들어가지 못했습니다. .env.local의 DEV_TEST_PASSWORD와 시험 계정을 확인하세요.");
  };

  const emailOk = EMAIL.test(email.trim()) && email.length <= 254;

  return (
    <div className="login">
      <h1>ULSAN 상대 분석</h1>
      <p className="sub">게임단 내부 전용</p>
      <p className="login-guide">메일로 온 링크를 누르거나 메일의 6자리 코드를 넣으면 들어옵니다. 비밀번호는 없습니다.</p>

      <form onSubmit={(e) => { e.preventDefault(); if (emailOk && !sent) void send(); }}>
        <label className="fld">
          <span>초대받은 이메일</span>
          <input type="email" autoComplete="email" placeholder="name@team.kr" value={email} disabled={sent} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
        </label>
        {err && !sent && <p className="err" role="alert">{err}</p>}
        {!sent && (
          <button className="btn pri wide" type="submit" disabled={!emailOk || busy !== ""}>
            {busy === "send" ? "보내는 중" : "로그인 링크 받기"}
          </button>
        )}
      </form>

      {sent && (
        <form onSubmit={(e) => { e.preventDefault(); if (code.length === 6) void verify(); }}>
          <p className="login-guide">
            {email}로 메일을 보냈습니다. 링크는 15분 동안 쓸 수 있습니다. 다른 기기에서 링크를 열었다면 이 화면에 코드를 넣으세요.
          </p>
          <label className="fld">
            <span>메일의 6자리 코드</span>
            <input className="num" inputMode="numeric" maxLength={6} autoComplete="one-time-code" placeholder="000000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          </label>
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn pri wide" type="submit" disabled={code.length !== 6 || busy !== ""}>
            {busy === "verify" ? "확인하는 중" : "확인하기"}
          </button>
          <div className="login-row">
            <button className="linkbtn" type="button" onClick={() => { setSent(false); setCode(""); setErr(""); }}>다른 이메일로</button>
            <button className="linkbtn num" type="button" disabled={wait > 0 || busy !== ""} onClick={send}>
              링크 다시 받기{wait > 0 && ` (${wait}초)`}
            </button>
          </div>
        </form>
      )}

      {devRoles.length === 1 && (
        <div className="login-dev">
          <p className="sub">미리 보기용입니다. 샘플 데이터를 선수 화면으로 둘러봅니다.</p>
          <div className="login-row">
            <button className="btn pri" type="button" disabled={busy !== ""} onClick={() => dev(devRoles[0])}>둘러보기</button>
          </div>
        </div>
      )}
      {devRoles.length > 1 && (
        <div className="login-dev">
          <p className="sub">개발용 시험 계정 (운영에서는 보이지 않음)</p>
          <div className="login-row">
            {devRoles.map((r) => (
              <button key={r} className="btn" type="button" disabled={busy !== ""} onClick={() => dev(r)}>{ROLE_LABEL[r]}로 들어가기</button>
            ))}
          </div>
        </div>
      )}

      <p className="login-foot sub">
        <Link href="/privacy">개인정보처리방침</Link> · 영상은 유튜브 플레이어로 재생되며 유튜브 약관이 적용됩니다.
      </p>
    </div>
  );
}
