"use client";

/** 사용자 (03 화면: /admin/users, FR-024, FR-012 메모 설정) */
import { useCallback, useEffect, useState } from "react";
import { useActiveData } from "./ActiveDataProvider";
import { ROLE_LABEL } from "./MeProvider";
import type { Memo } from "./MemoBox";
import { moveOf } from "@/data/selectors";
import { api, shortDate, hhmm } from "@/lib/client";

type User = { id: string; name: string; email: string; role: keyof typeof ROLE_LABEL; acceptedAt: string | null; revokedAt: string | null; deleteAt: string | null; lastSignInAt: string | null; me: boolean };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FAIL = "바꾸지 못했습니다. 잠시 뒤에 다시 시도하세요.";

export function AdminUsers() {
  const [users, setUsers] = useState<User[] | null | "error">(null);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const r = await api<{ items: User[] }>("/api/admin/users");
    setUsers(r.ok ? r.body?.items ?? [] : "error");
    if (!r.ok) setMsg(r.status === 503 ? "서버 전용 키가 없어 사용자 목록을 읽지 못했습니다. .env.local에 SUPABASE_SECRET_KEY를 넣으세요." : "사용자 목록을 불러오지 못했습니다.");
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="admin">
      <h1>사용자</h1>
      <Invite onDone={(m) => { setMsg(m); void load(); }} />
      {msg && <p className="sub" role="status">{msg}</p>}
      <section aria-label="사용자 목록">
        {users === "error" ? null : users === null ? (
          <div className="skel-list">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="skel" />)}</div>
        ) : (
          <div className="scroll">
            <table className="atable">
              <thead><tr><th>이름</th><th>이메일</th><th>역할</th><th>상태</th><th>마지막 로그인</th><th></th></tr></thead>
              <tbody>{users.map((u) => <UserRow key={u.id} u={u} admins={users.filter((x) => x.role === "admin" && !x.revokedAt).length} onChange={load} onMsg={setMsg} />)}</tbody>
            </table>
          </div>
        )}
      </section>
      <MemoSettings />
    </div>
  );
}

function Invite({ onDone }: { onDone: (msg: string) => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<keyof typeof ROLE_LABEL>("player");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const e = email.trim();
  const n = name.trim();
  const hint = e && !EMAIL.test(e) ? "이메일 형식이 아닙니다. 예: name@team.kr" : name.length > 20 ? "이름은 20자까지 씁니다." : "";
  const ok = EMAIL.test(e) && n.length >= 1 && n.length <= 20;
  const submit = async () => {
    if (!n) return setErr("이름을 넣으세요. 화면에 표시되는 이름입니다.");
    setBusy(true);
    setErr("");
    const r = await api("/api/admin/invites", { method: "POST", body: { email: e, name: n, role } });
    setBusy(false);
    if (r.ok) { setEmail(""); setName(""); setRole("player"); onDone(`${e}을 초대했습니다. 로그인 화면에서 이 이메일로 링크를 받으면 됩니다.`); }
    else setErr(r.status === 409 ? "이미 초대한 이메일입니다." : r.status === 503 ? "서버 전용 키가 없어 초대할 수 없습니다." : "초대하지 못했습니다. 계정도 만들지 않았습니다.");
  };
  return (
    <form className="invite" onSubmit={(ev) => { ev.preventDefault(); if (ok) void submit(); }}>
      <label className="fld"><span>이메일</span><input type="email" value={email} placeholder="name@team.kr" maxLength={254} onChange={(x) => setEmail(x.target.value)} /></label>
      <label className="fld"><span>이름</span><input value={name} placeholder="ULSAN" onChange={(x) => setName(x.target.value)} /></label>
      <label className="fld"><span>역할</span>
        <select value={role} onChange={(x) => setRole(x.target.value as keyof typeof ROLE_LABEL)}>
          {(Object.keys(ROLE_LABEL) as (keyof typeof ROLE_LABEL)[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </label>
      <button className="btn pri" type="submit" disabled={!ok || busy}>{busy ? "초대하는 중" : "초대하기"}</button>
      {(hint || err) && <p className="err" role="alert">{hint || err}</p>}
    </form>
  );
}

function UserRow({ u, admins, onChange, onMsg }: { u: User; admins: number; onChange: () => void; onMsg: (m: string) => void }) {
  const [confirm, setConfirm] = useState(false);
  const lastAdmin = u.role === "admin" && !u.revokedAt && admins <= 1;
  const patch = async (body: object) => {
    const r = await api(`/api/admin/users/${u.id}`, { method: "PATCH", body });
    onMsg(r.ok ? "" : r.status === 409 ? "관리자가 한 명은 있어야 합니다." : FAIL);
    onChange();
  };
  const status = u.revokedAt ? `접근 해제(${u.deleteAt ? shortDate(u.deleteAt) : ""} 삭제 예정)` : u.acceptedAt || u.lastSignInAt ? "로그인함" : "아직 로그인 안 함";
  return (
    <tr className={u.revokedAt ? "stale" : undefined}>
      <td>{u.name}{u.me && <span className="sub"> 나</span>}</td>
      <td>{u.email}</td>
      <td>
        <select aria-label={`${u.name} 역할`} value={u.role} disabled={lastAdmin || !!u.revokedAt} onChange={(e) => patch({ role: e.target.value })}>
          {(Object.keys(ROLE_LABEL) as (keyof typeof ROLE_LABEL)[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </td>
      <td>{status}</td>
      <td className="num">{u.lastSignInAt ? `${shortDate(u.lastSignInAt)} ${hhmm(u.lastSignInAt)}` : "—"}</td>
      <td>
        {u.revokedAt ? (
          <button className="linkbtn" type="button" onClick={() => patch({ revoked: false })}>다시 허용</button>
        ) : u.me ? null : confirm ? (
          <span className="sub">{u.name}의 접근을 해제합니다. 바로 로그아웃되고 30일 뒤 계정이 지워집니다.
            <button className="linkbtn danger" type="button" onClick={() => { setConfirm(false); void patch({ revoked: true }); }}>해제하기</button>
            <button className="linkbtn" type="button" onClick={() => setConfirm(false)}>취소</button>
          </span>
        ) : (
          <button className="linkbtn danger" type="button" onClick={() => setConfirm(true)}>접근 해제</button>
        )}
      </td>
    </tr>
  );
}

function MemoSettings() {
  const { state } = useActiveData();
  const data = state.status === "success" ? state.data : null;
  const [on, setOn] = useState<boolean | null>(null);
  const [memos, setMemos] = useState<(Memo & { authorName: string | null })[] | null>(null);
  const [msg, setMsg] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const loadMemos = useCallback(async () => {
    const r = await api<{ items: Memo[] }>("/api/memos");
    setMemos(r.body?.items ?? []);
  }, []);
  useEffect(() => {
    void api<{ memoEnabled: boolean }>("/api/admin/settings").then((r) => setOn(r.body?.memoEnabled ?? null));
    void loadMemos();
  }, [loadMemos]);

  const toggle = async () => {
    if (on === null) return;
    const next = !on;
    setOn(next);
    const r = await api<{ memoEnabled: boolean }>("/api/admin/settings", { method: "PATCH", body: { memoEnabled: next } });
    if (!r.ok) { setOn(!next); setMsg("메모 설정을 바꾸지 못했습니다."); } else setMsg("");
  };
  const del = async (id: string) => {
    setConfirm(null);
    const r = await api(`/api/memos/${id}`, { method: "DELETE" });
    setMsg(r.ok ? "메모를 지웠습니다." : "메모를 지우지 못했습니다.");
    void loadMemos();
  };
  const target = (m: Memo) => {
    const p = data?.players.find((x) => x.player_key === m.playerKey);
    const cmd = data ? moveOf(data, m.playerKey, m.moveKey)?.command : undefined;
    return `${p?.name ?? m.playerKey} · ${cmd ?? m.moveKey}${m.clipId ? " · 클립" : ""}`;
  };

  return (
    <section aria-labelledby="t-memo" className="memo-admin">
      <div className="sec-h"><h2 id="t-memo">메모 설정</h2></div>
      <div className="row">
        <button type="button" role="switch" aria-checked={!!on} className={`btn${on ? " on" : ""}`} disabled={on === null} onClick={toggle}>메모 기능 {on === null ? "" : on ? "켜짐" : "꺼짐"}</button>
        <span className="sub">끄면 선수와 코치 화면에서 메모가 모두 사라집니다. 남긴 메모는 지워지지 않습니다.</span>
      </div>
      {msg && <p className="sub" role="status">{msg}</p>}
      {memos === null ? null : memos.length === 0 ? (
        <p className="none">남긴 메모가 없습니다.</p>
      ) : (
        <div className="scroll">
          <table className="atable">
            <thead><tr><th>대상</th><th>작성자</th><th>날짜</th><th>본문</th><th></th></tr></thead>
            <tbody>
              {memos.map((m) => (
                <tr key={m.id} className={m.stale ? "stale" : undefined}>
                  <td><span className="cmd">{target(m)}</span>{m.stale && <span className="sub"> 이전 데이터의 메모</span>}</td>
                  <td>{m.authorName ?? "삭제된 사용자"}</td>
                  <td className="num">{shortDate(m.createdAt)}</td>
                  <td className="msg">{m.body}</td>
                  <td>{confirm === m.id ? (
                    <span className="sub">이 메모를 지웁니다. 되돌릴 수 없습니다.
                      <button className="linkbtn" type="button" onClick={() => del(m.id)}>지우기</button>
                      <button className="linkbtn" type="button" onClick={() => setConfirm(null)}>취소</button>
                    </span>
                  ) : <button className="linkbtn" type="button" onClick={() => setConfirm(m.id)}>지우기</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
