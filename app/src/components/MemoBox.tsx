"use client";

/** 코치 메모 (FR-012). 메모가 꺼지면 선수·코치 화면에서 이 칸 전체가 없다 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api, shortDate } from "@/lib/client";
import { useSession } from "./MeProvider";

export type Memo = {
  id: string; targetType: "move" | "clip"; playerKey: string; moveKey: string; clipId: string | null; body: string;
  authorName: string | null; mine: boolean; createdAt: string; stale: boolean;
};

export function useMemos(playerKey: string, moveKey: string | undefined) {
  const { memoEnabled } = useSession();
  // 메모가 꺼지면 관리자도 이 화면들에서는 보지 않는다(관리자는 사용자 화면의 메모 목록에서 봄)
  const on = memoEnabled;
  const [items, setItems] = useState<Memo[] | null>(null);
  const [disabled, setDisabled] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!on || !moveKey) return;
    const mine = ++seq.current;
    const r = await api<{ items: Memo[] }>(`/api/memos?${new URLSearchParams({ player: playerKey, move: moveKey })}`);
    if (mine !== seq.current) return; // 빨리 넘기면 늦게 온 이전 기술의 응답은 버린다
    if (r.error === "MEMO_DISABLED") setDisabled(true);
    setItems(r.body?.items ?? []);
  }, [on, playerKey, moveKey]);
  useEffect(() => {
    setItems(null);
    void load();
  }, [load]);
  return { on: on && !disabled, items, reload: load, disabledNow: disabled };
}

const MAX = 1000;

export function MemoBox({ playerKey, moveKey, clipId, clipLabel }: { playerKey: string; moveKey: string; clipId?: string; clipLabel?: string }) {
  const { me } = useSession();
  const { on, items, reload, disabledNow } = useMemos(playerKey, moveKey);
  const canWrite = me.role === "coach" || me.role === "admin";
  const [target, setTarget] = useState<"move" | "clip">("move");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<{ id: string; body: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  useEffect(() => { if (!clipId) setTarget("move"); }, [clipId]);

  if (disabledNow) return <section className="sect"><p className="sect-note">관리자가 메모를 껐습니다.</p></section>;
  if (!on) return null;

  const shown = (items ?? []).filter((m) => m.targetType === "move" || (clipId && m.clipId === clipId));
  const trimmed = body.trim();
  const tooLong = body.length > MAX;

  const save = async () => {
    if (!trimmed) return setErr("메모 내용을 넣으세요.");
    setBusy(true);
    setErr("");
    const r = await api("/api/memos", { method: "POST", body: { targetType: target, playerKey, moveKey, clipId: target === "clip" ? clipId : null, body: trimmed } });
    setBusy(false);
    if (r.ok) { setBody(""); void reload(); }
    else setErr(r.error === "MEMO_DISABLED" ? "관리자가 메모를 껐습니다." : r.error === "UNKNOWN_TARGET" ? "이 기술이나 장면이 지금 데이터에 없어 메모를 남길 수 없습니다." : "메모를 저장하지 못했습니다. 잠시 뒤에 다시 시도하세요.");
  };

  const saveEdit = async () => {
    if (!edit) return;
    const t = edit.body.trim();
    if (!t || t.length > MAX) return;
    const r = await api(`/api/memos/${edit.id}`, { method: "PATCH", body: { body: t } });
    if (r.ok) { setEdit(null); void reload(); } else setErr("메모를 고치지 못했습니다.");
  };

  const del = async (id: string) => {
    const r = await api(`/api/memos/${id}`, { method: "DELETE" });
    setConfirmDel(null);
    if (r.ok) void reload(); else setErr("메모를 지우지 못했습니다.");
  };

  return (
    <section className="sect memo">
      <h3 className="sect-h">코치 메모{items && shown.length > 0 && <span className="num"> {shown.length}</span>}</h3>
      {items === null ? (
        <p className="sub">불러오는 중</p>
      ) : shown.length === 0 ? (
        <p className="none">남긴 메모가 없습니다.</p>
      ) : (
        <ul className="memo-list">
          {shown.map((m) => (
            <li key={m.id} className={m.stale ? "stale" : undefined}>
              <p className="memo-meta sub num">
                {m.authorName ?? "삭제된 사용자"} · {shortDate(m.createdAt)}{m.targetType === "clip" && " · 이 장면"}{m.stale && " · 이전 데이터의 메모"}
              </p>
              {edit?.id === m.id ? (
                <div className="memo-edit">
                  <label className="fld"><span>메모 고치기</span><textarea value={edit.body} onChange={(e) => setEdit({ id: m.id, body: e.target.value })} /></label>
                  <div className="row">
                    <button className="btn pri" type="button" disabled={!edit.body.trim() || edit.body.length > MAX} onClick={saveEdit}>저장</button>
                    <button className="linkbtn" type="button" onClick={() => setEdit(null)}>취소</button>
                  </div>
                </div>
              ) : (
                <p className="memo-body">{m.body}</p>
              )}
              {(m.mine || me.role === "admin") && edit?.id !== m.id && (
                confirmDel === m.id ? (
                  <p className="row sub">이 메모를 지웁니다. 되돌릴 수 없습니다.
                    <button className="linkbtn" type="button" onClick={() => del(m.id)}>지우기</button>
                    <button className="linkbtn" type="button" onClick={() => setConfirmDel(null)}>취소</button>
                  </p>
                ) : (
                  <p className="row">
                    <button className="linkbtn" type="button" onClick={() => setEdit({ id: m.id, body: m.body })}>고치기</button>
                    <button className="linkbtn" type="button" onClick={() => setConfirmDel(m.id)}>지우기</button>
                  </p>
                )
              )}
            </li>
          ))}
        </ul>
      )}

      {canWrite && (
        <form className="memo-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          {clipId && (
            <div className="row" role="radiogroup" aria-label="메모 대상">
              <label className="chk"><input type="radio" name="memo-target" checked={target === "move"} onChange={() => setTarget("move")} />이 기술에</label>
              <label className="chk"><input type="radio" name="memo-target" checked={target === "clip"} onChange={() => setTarget("clip")} />지금 장면에{clipLabel && <span className="sub"> ({clipLabel})</span>}</label>
            </div>
          )}
          <label className="fld">
            <span>메모 내용</span>
            <textarea value={body} placeholder="막힌 뒤 행동, 연습 방법" onChange={(e) => { setBody(e.target.value); setErr(""); }} />
          </label>
          <p className={`sub num${tooLong ? " err" : ""}`}>{tooLong ? `1,000자까지 쓸 수 있습니다. (지금 ${body.length}자)` : `${body.length}/1000`}</p>
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn" type="submit" disabled={!trimmed || tooLong || busy}>{busy ? "저장하는 중" : "메모 남기기"}</button>
        </form>
      )}
    </section>
  );
}
