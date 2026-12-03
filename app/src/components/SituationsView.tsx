"use client";

/** 상황별 분석 화면 (03 화면: /situations/[playerKey], FR-007) */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useActiveData } from "./ActiveDataProvider";
import { Cmd } from "./Cmd";
import { ClipPlayer } from "./ClipPlayer";
import { AnswerStrip } from "./PlayerView";
import type { AnalysisData, SituationRow } from "@/data/schema";
import {
  RESULT_LABEL,
  bucketLabel,
  bucketsFor,
  clipPlayback,
  fmtClock,
  moveOf,
  selectClipContext,
  selectDataStatus,
  selectDimensions,
  selectLiftStep,
  selectMoveRank,
  selectTopSituations,
} from "@/data/selectors";

export function SituationsView({ playerKey }: { playerKey: string }) {
  const { state, reload } = useActiveData();
  if (state.status === "loading") return <p className="state-msg">불러오는 중</p>;
  if (state.status === "empty") return <p className="state-msg">아직 데이터가 없습니다. 관리자가 데이터를 올리면 여기에 나옵니다.</p>;
  if (state.status === "error")
    return (
      <div className="state-msg">
        <p>분석 데이터를 받지 못했습니다.</p>
        <button className="btn" type="button" onClick={reload}>다시 시도</button>
      </div>
    );
  return <Loaded data={state.data} playerKey={playerKey} />;
}

type Pick = { move: string; dim: string; bucket: string };

const sceneClips = (d: AnalysisData, playerKey: string, p: Pick) =>
  d.clips
    .filter((c) => c.player_key === playerKey && c.move_key === p.move && c.context[p.dim] === p.bucket)
    .sort((a, b) => Number(b.reviewed) - Number(a.reviewed) || a.move_start_sec - b.move_start_sec);

function Loaded({ data, playerKey }: { data: AnalysisData; playerKey: string }) {
  const router = useRouter();
  const q = useSearchParams();
  const player = data.players.find((p) => p.player_key === playerKey);
  const rank = useMemo(() => selectMoveRank(data, playerKey), [data, playerKey]);
  const dims = selectDimensions(data);
  const rowIndex = useMemo(() => {
    const m = new Map<string, SituationRow>();
    for (const r of data.situational.rows) if (r.player_key === playerKey) m.set(`${r.move_key}|${r.dimension}|${r.bucket}`, r);
    return m;
  }, [data, playerKey]);
  const panelRef = useRef<HTMLElement>(null);
  const [queue, setQueue] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(0);

  // 주소의 칸 값은 지금 데이터에 있는 기술·상황·구간일 때만 받는다(없는 값은 조용히 무시)
  const rawPick: Pick | null = q.get("move") && q.get("dim") && q.get("bucket") ? { move: q.get("move")!, dim: q.get("dim")!, bucket: q.get("bucket")! } : null;
  const pickDim = rawPick ? dims.find((d) => d.key === rawPick.dim && d.available) : undefined;
  const pick: Pick | null =
    rawPick && pickDim && rank.some((r) => r.usage.move_key === rawPick.move) && bucketsFor(pickDim, playerKey).some((b) => b.key === rawPick.bucket) ? rawPick : null;

  // 판을 연 칸: 닫으면 초점을 그 칸으로 돌려준다(키보드로 표를 이어서 볼 수 있게)
  const opener = useRef<HTMLElement | null>(null);
  const close = () => {
    // 닫아도 고른 기술 줄 표시(?focus)는 남겨, 기술별로 돌아갈 때 그 기술을 들고 간다
    router.replace(`/situations/${playerKey}${pick ? `?focus=${encodeURIComponent(pick.move)}` : ""}`, { scroll: false });
    const back = opener.current;
    if (back) setTimeout(() => back.isConnected && back.focus(), 60);
  };
  const choose = (p: Pick) => {
    if (document.activeElement instanceof HTMLElement && document.activeElement.closest(".sit-main")) opener.current = document.activeElement;
    setSceneIdx(0);
    setQueue(false);
    router.replace(`/situations/${playerKey}?${new URLSearchParams(p)}`, { scroll: false });
    // 세로 화면·휴대폰에서는 재생 칸이 표 아래에 있어 그 자리로 내려 준다
    if (window.matchMedia("(max-width: 959px)").matches) setTimeout(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    // 판이 열리며 표가 좁아지면 고른 칸이 가려지지 않게 보이는 곳으로
    else setTimeout(() => document.querySelector(".cell.cur")?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" }), 320);
    // 판이 열리면 초점을 판 제목으로: 키보드로 79칸을 지나지 않고 바로 재생 조작으로
    setTimeout(() => panelRef.current?.querySelector<HTMLElement>(".sp-head h2")?.focus({ preventScroll: true }), 80);
  };
  const pickOpen = !!(q.get("move") && q.get("dim") && q.get("bucket"));
  useEffect(() => {
    if (!pickOpen) return;
    const onKey = (e: KeyboardEvent) => {
      // 메뉴 서랍이 열려 있으면 Escape는 서랍 몫
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector('#app-drawer[data-open="true"]')) return;
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickOpen, playerKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!player)
    return (
      <div className="state-msg">
        <p>이 선수는 지금 데이터에 없습니다.</p>
        <Link className="btn" href="/">상대 요약으로</Link>
      </div>
    );

  const prepNames = dims.filter((d) => !d.available).map((d) => d.name);
  if (!dims.some((d) => d.available))
    return <p className="state-msg">상황별 분석은 준비 중입니다. 분석 데이터가 들어오면 이 자리에 표가 나옵니다.</p>;

  // 위 3칸: 세 화면(상대 요약·기술별·상황별)이 같은 규칙 selectTopSituations로 고른다. 데이터에 요약 문장이 있으면 글만 그것으로
  const summaries = selectTopSituations(data, playerKey).slice(0, 3).map((r) => {
    const given = data.situational.summary.find((s) => s.player_key === playerKey && s.move_key === r.move_key && s.dimension === r.dimension && s.bucket === r.bucket);
    const { dimName, bucketLabel: bl } = bucketLabel(data, r.dimension, r.bucket, playerKey);
    const cmd = moveOf(data, playerKey, r.move_key)?.command ?? r.move_key;
    return { text: given?.text ?? `${dimName} ${bl}일 때 ${cmd}을 평소의 ${r.lift?.toFixed(1)}배`, pick: { move: r.move_key, dim: r.dimension, bucket: r.bucket } };
  });

  const steps = data.meta.display.lift_steps;
  const scenes = pick ? sceneClips(data, playerKey, pick) : [];
  const scene = scenes[Math.min(sceneIdx, scenes.length - 1)];
  const pickLabel = pick ? bucketLabel(data, pick.dim, pick.bucket, playerKey) : null;
  const pickMove = pick ? moveOf(data, playerKey, pick.move) : undefined;
  const pickCmd = pickMove?.command ?? pick?.move ?? null;

  return (
    <div className={`sit${pick ? " has-pick" : ""}`}>
      <h1 className="vh">{player.name} {player.character_name} 상황별 분석</h1>
      <div className="sit-main">
      {summaries.length > 0 && (
        <section className="sit-top" aria-labelledby="t-top">
          <h2 id="t-top" className="sect-h">이 선수가 더 자주 쓰는 상황</h2>
          <ol className="tops">
            {summaries.map((s, i) => {
              const row = s.pick ? rowIndex.get(`${s.pick.move}|${s.pick.dim}|${s.pick.bucket}`) : undefined;
              const count = s.pick ? sceneClips(data, playerKey, s.pick).length : 0;
              const on = !!(s.pick && pick && s.pick.move === pick.move && s.pick.dim === pick.dim && s.pick.bucket === pick.bucket);
              return (
                <li key={i} className={on ? "cur" : undefined}>
                  <span className="tops-n num">{i + 1}</span>
                  <p className="tops-text">{s.text}</p>
                  <p className="tops-meta num">
                    {row && <>{row.n}회 사용{row.lift_ci && ` · ${row.lift_ci[0].toFixed(1)}~${row.lift_ci[1].toFixed(1)}배 사이`}</>}
                    {s.pick && count > 0 && (
                      <button className="linkbtn" type="button" onClick={() => choose(s.pick!)}>영상 장면 {count}개 재생</button>
                    )}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className="sit-table" aria-labelledby="t-matrix">
          <div className="tbl-h">
            <h2 id="t-matrix">기술 × 상황</h2>
            <p>칸의 숫자 = 그 상황에서 평소(전체 평균)보다 몇 배 자주 쓰는지. 칸을 누르면 장면을 재생합니다.</p>
          </div>
          <div className="legend">
            <span><i className="sw h1" /><i className="sw h2" />주황 칸 = 확실히 더 씀({steps.hot1}배 이상, 진하면 {steps.hot2}배 이상)</span>
            <span><i className="sw c1" /><i className="sw c2" />회색 칸 = 확실히 덜 씀({steps.cold1}배 이하)</span>
            <span><i className="sw fade" /><i className="sw fade c" />밑줄만 = 차이가 있어 보이나 확실치 않음</span>
            <span><i className="sw low" />빗금 = 표본 적음</span>
          </div>
          <div className="scroll heat-wrap">
            <table className="heat num" style={{ minWidth: `calc(var(--cmdw) + ${dims.filter((d) => d.available).reduce((n, d) => n + bucketsFor(d, playerKey).length, 0)} * var(--minc))` }}>
              {/* 칸 폭을 열 이름 길이와 상관없이 모두 같게(table-layout: fixed). 묶음 경계는 칸 사이 틈의 세로선 */}
              <colgroup>
                <col style={{ width: "var(--cmdw)" }} />
                {dims.filter((d) => d.available).flatMap((d) => bucketsFor(d, playerKey).map((b) => <col key={`${d.key}-${b.key}`} />))}
              </colgroup>
              <thead>
                <tr>
                  <th className="corner" rowSpan={2}>기술</th>
                  {dims.filter((d) => d.available).map((d) => (
                    <th key={d.key} colSpan={bucketsFor(d, playerKey).length} className="grp-h">{d.name}</th>
                  ))}
                </tr>
                <tr>
                  {dims.filter((d) => d.available).flatMap((d) =>
                    bucketsFor(d, playerKey).map((b, i) => <th key={`${d.key}-${b.key}`} className={[i === 0 ? "gs" : "", /[+]/.test(b.label) ? "cmdh" : ""].filter(Boolean).join(" ") || undefined}>{b.label}</th>),
                  )}
                </tr>
              </thead>
              <tbody>
                {rank.map((r) => (
                  <tr key={r.usage.move_key} className={r.usage.move_key === (pick?.move ?? q.get("focus")) ? "focus" : undefined}>
                    <th className="cmd" scope="row"><Cmd withText>{r.command}</Cmd></th>
                    {dims.filter((d) => d.available).flatMap((d) =>
                      bucketsFor(d, playerKey).map((b, i) => {
                            const row = rowIndex.get(`${r.usage.move_key}|${d.key}|${b.key}`);
                            const lift = row?.lift ?? null;
                            const step = selectLiftStep(lift, steps);
                            const cls = ["cell", step === 2 ? "h2" : step === 1 ? "h1" : step === -1 ? "c1" : step === -2 ? "c2" : "", row?.highlight ? "hi" : "", row?.low_sample ? "low" : "", pick && pick.move === r.usage.move_key && pick.dim === d.key && pick.bucket === b.key ? "cur" : ""].filter(Boolean).join(" ");
                            return (
                              <td key={`${d.key}-${b.key}`} className={i === 0 ? "gs" : undefined}>
                                <button
                                  type="button"
                                  className={cls}
                                  disabled={lift === null}
                                  aria-label={`${r.command} · ${d.name} ${b.label} · ${lift === null ? "값 없음" : `${lift.toFixed(1)}배`}${row?.highlight ? " · 믿을 만한 차이" : ""}${row?.low_sample ? " · 표본 적음" : ""}`}
                                  onClick={() => choose({ move: r.usage.move_key, dim: d.key, bucket: b.key })}
                                >
                                  {lift === null ? "—" : lift.toFixed(1)}
                                </button>
                              </td>
                            );
                          }),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="tbl-foot">{(() => { const st = selectDataStatus(data); return `데이터 ${st.versionText}${st.isSample ? " · 샘플" : ""} · ${st.generatedText} 만듦 · `; })()}기술 {rank.length}개{prepNames.length > 0 && ` · 준비 중인 상황(${prepNames.join(", ")})은 데이터가 들어오면 열이 생깁니다.`}</p>
        </section>
      </div>

        {pick && (
        <aside className="spanel" ref={panelRef} key={`${pick.move}|${pick.dim}|${pick.bucket}`} aria-label="고른 칸의 장면">
            <>
              <div className="sp-head">
                <h2 tabIndex={-1}><Cmd withText>{pickCmd}</Cmd></h2>
                <button className="btn sm" type="button" onClick={close}>닫기</button>
                <p>{pickLabel?.dimName} {pickLabel?.bucketLabel} · 장면 <span className="num">{scenes.length}</span>개</p>
              </div>
              {pickMove && <AnswerStrip data={data} move={pickMove} />}
              <Link className="linkbtn sp-more" href={`/players/${playerKey}?move=${encodeURIComponent(pick.move)}`}>이 기술 자세히 보기</Link>
              {scene ? (
                <>
                  <div className="sp-vid">
                    <ClipPlayer
                      key={clipPlayback(data, scene).youtubeId ?? "none"}
                      clip={clipPlayback(data, scene)}
                      loop={!queue}
                      title={`장면 ${Math.min(sceneIdx, scenes.length - 1) + 1} / ${scenes.length}`}
                      onEnded={() => (queue && sceneIdx < scenes.length - 1 ? setSceneIdx(sceneIdx + 1) : setQueue(false))}
                      extra={scenes.length > 1 ? (
                        <button className={`btn${queue ? " on" : ""}`} type="button" aria-pressed={queue} onClick={() => setQueue(!queue)}>
                          {queue ? "연속 재생 끄기" : "연속 재생"}
                        </button>
                      ) : undefined}
                    />
                  </div>
                  <ol className="clist sp-list num">
                    {scenes.map((c, i) => {
                      const v = data.videos.find((x) => x.video_key === c.video_key);
                      const ctx = selectClipContext(data, c).filter((x) => x.key !== pick.dim).slice(0, 2).map((x) => x.value).join(" · ");
                      return (
                        <li key={c.clip_id}>
                          <button type="button" className={i === sceneIdx ? "cur" : undefined} aria-current={i === sceneIdx} onClick={() => { setQueue(false); setSceneIdx(i); }}>
                            <span className="ci">{i + 1}</span>
                            <span className="ct">{v?.event_name}{c.round_label && ` · ${c.round_label}`}</span>
                            <span className="cc">{fmtClock(clipPlayback(data, c).moveStart)}</span>
                            <span className="cf">{[c.context_detail?.[pick.dim], ctx].filter(Boolean).join(" · ")}</span>
                            {c.result && <span className="cv">{RESULT_LABEL[c.result]}</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </>
              ) : (
                <p className="state-msg">이 상황의 장면이 없습니다.</p>
              )}
            </>
        </aside>
        )}
    </div>
  );
}
