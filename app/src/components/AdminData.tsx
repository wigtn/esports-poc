"use client";

/** 데이터 교체 (03 화면: /admin/data, FR-020·021·023) */
import { useCallback, useEffect, useState } from "react";
import { useActiveData } from "./ActiveDataProvider";
import { FILE_NAMES, type FileName } from "@/data/schema";
import { validateFiles, type Issue } from "@/data/validate";
import { api, shortDate, hhmm } from "@/lib/client";

type Version = { versionId: string; version: string; status: "validated" | "failed"; isActive: boolean; isSample: boolean; uploadedBy: string | null; createdAt: string; note: string | null };
type ErrRow = { videoKey: string; code: number; count: number; lastAt: string };
type Row = { file: string; count?: number; result: "ok" | "error" | "warning" | "checking"; message?: string };
const MAX_FILE = 10 * 1024 * 1024;
const MAX_ALL = 30 * 1024 * 1024;
const MB = (n: number) => (n / 1048576).toFixed(1);

/** XHR로 올려야 진행률을 볼 수 있다 */
function put(url: string, file: File, onProgress: (done: number) => void) {
  return new Promise<boolean>((resolve) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", "application/json");
    x.upload.onprogress = (e) => onProgress(e.loaded);
    x.onload = () => resolve(x.status >= 200 && x.status < 300);
    x.onerror = () => resolve(false);
    x.send(file);
  });
}

/** 버전 표기: 데이터에 v가 붙어 와도 한 번만 */
const vv = (v: string | null | undefined) => (v ? `v${v.replace(/^v/i, "")}` : "");

export function AdminData() {
  const { reload, state } = useActiveData();
  const videoName = (k: string) => (state.status === "success" ? state.data.videos.find((v) => v.video_key === k) : undefined)?.event_name;
  const [files, setFiles] = useState<Partial<Record<FileName, File>>>({});
  const [problem, setProblem] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [version, setVersion] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<"" | "check" | "upload">("");
  const [msg, setMsg] = useState("");
  const [history, setHistory] = useState<Version[] | null | "error">(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [errs, setErrs] = useState<ErrRow[]>([]);

  const loadHistory = useCallback(async () => {
    const r = await api<{ items: Version[] }>("/api/admin/data-versions");
    setHistory(r.ok ? r.body?.items ?? [] : "error");
    if (!r.ok) setMsg(r.status === 503 ? "서버 전용 키가 없어 버전 기록을 읽지 못했습니다. .env.local에 SUPABASE_SECRET_KEY를 넣으세요." : "버전 기록을 불러오지 못했습니다.");
  }, []);
  useEffect(() => {
    void loadHistory();
    void api<{ items: ErrRow[] }>("/api/admin/playback-errors?days=7").then((r) => setErrs(r.body?.items ?? []));
  }, [loadHistory]);

  // 파일을 고르면 브라우저에서 같은 검사를 먼저 돌려 바로 보여 준다(올릴 때 서버가 다시 검사)
  const pick = async (list: FileList | null) => {
    setMsg("");
    setRows(null);
    setVersion(null);
    const picked: Partial<Record<FileName, File>> = {};
    for (const f of Array.from(list ?? [])) if ((FILE_NAMES as readonly string[]).includes(f.name)) picked[f.name as FileName] = f;
    setFiles(picked);
    const missing = FILE_NAMES.filter((n) => !picked[n]);
    if (missing.length) return setProblem(`8개 파일이 모두 필요합니다. 빠진 파일: ${missing.join(", ")}`);
    const big = FILE_NAMES.find((n) => picked[n]!.size > MAX_FILE);
    if (big) return setProblem(`${big}이 ${MB(picked[big]!.size)}MB입니다. 파일당 10MB, 8개 합계 30MB까지 올릴 수 있습니다.`);
    const total = FILE_NAMES.reduce((s, n) => s + picked[n]!.size, 0);
    if (total > MAX_ALL) return setProblem(`8개 합계가 ${MB(total)}MB입니다. 파일당 10MB, 8개 합계 30MB까지 올릴 수 있습니다.`);
    setProblem("");
    setBusy("check");
    setRows(FILE_NAMES.map((n) => ({ file: n, result: "checking" })));
    const raw: Partial<Record<FileName, unknown>> = {};
    const bad: Row[] = [];
    for (const n of FILE_NAMES) {
      try { raw[n] = JSON.parse(await picked[n]!.text()); } catch { bad.push({ file: n, result: "error", message: "JSON으로 읽을 수 없습니다" }); }
    }
    const meta = raw["meta.json"] as { schema_version?: unknown; data_version?: string } | undefined;
    if (meta && meta.schema_version !== 1) { setBusy(""); setRows(null); return setProblem("이 앱은 형식 버전 1만 읽습니다. 앱을 먼저 바꿔야 합니다."); }
    const issues: Issue[] = bad.length ? [] : validateFiles(raw).issues;
    const count = (n: FileName) => { const v = raw[n] as Record<string, unknown> | undefined; const a = v && Object.values(v).find(Array.isArray); return Array.isArray(a) ? a.length : 1; };
    const out: Row[] = [...bad];
    for (const n of FILE_NAMES) if (!bad.some((b) => b.file === n)) {
      const es = issues.filter((i) => i.file === n && i.level === "error");
      const ws = issues.filter((i) => i.file === n && i.level === "warning");
      out.push({ file: n, count: count(n), result: es.length ? "error" : ws.length ? "warning" : "ok", message: (es.length ? es : ws).slice(0, 100).map((i) => `${i.where} ${i.message}`.trim()).join("\n") + ((es.length || ws.length) > 100 ? `\n외 ${(es.length || ws.length) - 100}개` : "") });
    }
    const bundle = issues.filter((i) => i.file === "(묶음)");
    if (bundle.length) out.push({ file: "파일 간 연결", result: bundle.some((i) => i.level === "error") ? "error" : "warning", message: bundle.slice(0, 100).map((i) => `${i.where} ${i.message}`.trim()).join("\n") });
    setRows(out);
    setVersion(meta?.data_version ?? null);
    setBusy("");
  };

  const errorCount = rows?.filter((r) => r.result === "error").length ?? 0;
  const ready = !!rows && !errorCount && !problem && busy === "";

  const upload = async () => {
    setBusy("upload");
    setMsg("");
    const prep = await api<{ uploadId: string; urls: Record<string, string> }>("/api/admin/uploads", { method: "POST", body: { files: FILE_NAMES } });
    if (!prep.ok || !prep.body) { setBusy(""); return setMsg(prep.status === 503 ? "서버 전용 키가 없어 올릴 수 없습니다. .env.local에 SUPABASE_SECRET_KEY를 넣으세요." : "올릴 준비를 하지 못했습니다."); }
    for (const n of FILE_NAMES) {
      const ok = await put(prep.body.urls[n], files[n]!, (d) => setProgress((p) => ({ ...p, [n]: d })));
      if (!ok) { setBusy(""); return setMsg(`${n}을 올리지 못했습니다. 다시 올리기를 누르세요.`); }
    }
    const reg = await api<{ versionId: string; version: string; report: Row[] }>("/api/admin/data-versions", { method: "POST", body: { uploadId: prep.body.uploadId, note } });
    if (!reg.ok || !reg.body) {
      setBusy("");
      const b = reg.body as unknown as { error?: { message?: string }; report?: Row[] } | null;
      if (b?.report) setRows(b.report.filter((r) => r.result !== "ok"));
      return setMsg(reg.status === 409 ? `검사를 통과한 ${vv(version)}이 이미 있습니다. meta.json의 data_version을 올리세요.` : reg.status === 404 ? "올린 임시 파일을 찾지 못했습니다(1시간이 지나면 지웁니다). 다시 올리세요." : b?.error?.message ?? "검사에서 막혔습니다.");
    }
    const act = await api(`/api/admin/data-versions/${reg.body.versionId}/activate`, { method: "POST" });
    setBusy("");
    if (!act.ok) return setMsg("올렸지만 활성화하지 못했습니다. 아래 버전 기록에서 다시 활성화하세요.");
    setMsg(`${vv(reg.body.version)}를 활성화했습니다.`);
    setFiles({}); setRows(null); setNote(""); setProgress({});
    void loadHistory();
    reload();
  };

  const rollback = async (v: Version) => {
    setConfirm(null);
    const r = await api(`/api/admin/data-versions/${v.versionId}/activate`, { method: "POST" });
    setMsg(r.ok ? `${vv(v.version)}로 되돌렸습니다.` : "되돌리지 못했습니다.");
    void loadHistory();
    if (r.ok) reload();
  };

  return (
    <div className="admin">
      <h1>데이터 교체</h1>
      <p className="sub only-small">PC에서 여는 것을 권합니다.</p>

      <label
        className={`drop${busy ? " busy" : ""}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); if (!busy) void pick(e.dataTransfer.files); }}
      >
        <input type="file" multiple accept=".json,application/json" onChange={(e) => pick(e.target.files)} disabled={!!busy} />
        <span>분석 쪽에서 받은 JSON 8개를 한 번에 끌어다 놓으세요 · <u>파일 고르기</u></span>
      </label>
      {problem && <p className="err" role="alert">{problem}</p>}

      {rows && (
        <section aria-labelledby="t-rep">
          <div className="sec-h"><h2 id="t-rep">형식 검사{version && ` · ${vv(version)} 후보`}{errorCount ? ` ${errorCount}개 오류, 올릴 수 없음` : rows.some((r) => r.result === "checking") ? "" : " · 통과"}</h2></div>
          <div className="scroll">
            <table className="atable num">
              <thead><tr><th>파일</th><th>항목 수</th><th>결과</th><th>내용</th>{busy === "upload" && <th>올리기</th>}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.file} className={r.result}>
                    <td>{r.file}</td>
                    <td>{r.count?.toLocaleString() ?? ""}</td>
                    <td>{{ ok: "통과", error: "오류", warning: "경고", checking: "검사 중" }[r.result]}</td>
                    <td className="msg">{r.message}</td>
                    {busy === "upload" && <td>{files[r.file as FileName] ? `${MB(progress[r.file] ?? 0)}/${MB(files[r.file as FileName]!.size)}MB` : ""}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {rows && (
        <div className="row">
          <label className="fld"><span>이 버전 메모</span><input value={note} maxLength={60} placeholder="12/1 초안" onChange={(e) => setNote(e.target.value)} /></label>
          <button className="btn pri" type="button" disabled={!ready} onClick={upload}>{busy === "upload" ? "올리는 중" : `${version ? `${vv(version)} ` : ""}올리기`}</button>
          {errorCount > 0 && <span className="sub">오류 {errorCount}개를 고친 파일을 다시 넣으면 올릴 수 있습니다.</span>}
        </div>
      )}
      {msg && <p className="sub" role="status">{msg}</p>}

      <section aria-labelledby="t-hist">
        <div className="sec-h"><h2 id="t-hist">버전 기록</h2></div>
        {history === "error" ? null : history === null ? (
          <div className="skel-list">{[0, 1, 2].map((i) => <span key={i} className="skel" />)}</div>
        ) : history.length === 0 ? (
          <p className="state-msg">아직 올린 데이터가 없습니다. 분석 쪽에서 받은 JSON 8개를 위에 놓으세요.</p>
        ) : (
          <div className="scroll">
            <table className="atable num">
              <thead><tr><th>버전</th><th>올린 때</th><th>올린 사람</th><th>메모</th><th>상태</th><th></th></tr></thead>
              <tbody>
                {history.map((v) => (
                  <tr key={v.versionId}>
                    <td>{vv(v.version)}{v.isSample && " 샘플"}</td>
                    <td>{shortDate(v.createdAt)} {hhmm(v.createdAt)}</td>
                    <td>{v.uploadedBy ?? "—"}</td>
                    <td>{v.note ?? ""}</td>
                    <td>{v.isActive ? <b className="st-ok">지금 쓰는 중</b> : v.status === "failed" ? <span className="st-bad">검사 실패</span> : <span className="st-old">이전</span>}</td>
                    <td>
                      {!v.isActive && v.status === "validated" && (confirm === v.versionId ? (
                        <span className="sub">{vv(v.version)}로 되돌립니다. 지금 열려 있는 화면에 새 데이터 알림이 뜹니다.
                          <button className="linkbtn" type="button" onClick={() => rollback(v)}>되돌리기</button>
                          <button className="linkbtn" type="button" onClick={() => setConfirm(null)}>취소</button>
                        </span>
                      ) : (
                        <button className="linkbtn" type="button" onClick={() => setConfirm(v.versionId)}>되돌리기</button>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {errs.length > 0 && (
        <section aria-labelledby="t-err">
          <div className="sec-h"><h2 id="t-err">재생 오류가 많은 영상</h2><span className="sub">최근 7일</span></div>
          <div className="scroll">
            <table className="atable num">
              <thead><tr><th>영상</th><th>오류 번호</th><th>횟수</th><th>마지막</th></tr></thead>
              <tbody>{errs.map((e) => <tr key={`${e.videoKey}|${e.code}`}><td>{videoName(e.videoKey) ?? e.videoKey}{videoName(e.videoKey) && <span className="sub"> {e.videoKey}</span>}</td><td>{e.code}</td><td>{e.count}</td><td>{shortDate(e.lastAt)} {hhmm(e.lastAt)}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
