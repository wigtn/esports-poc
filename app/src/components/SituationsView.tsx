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
  hasMoveDetail,
  selectDataStatus,
  selectDimensions,
  selectLiftStep,
  selectMoveRank,
  selectSituationCards,
  type SituationCard,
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

/** 고른 칸이 카드·참고 목록에 있으면 표를 펼치지 않는다 */
function isCurCard(cards: ReturnType<typeof selectSituationCards>, p: Pick) {
  return [...cards.more, ...cards.less, ...cards.unsure].some((c) => c.row.move_key === p.move && c.row.dimension === p.dim && c.row.bucket === p.bucket);
}

/** 상황 카드 하나: 기술(커맨드·이름·판정) → 문장 → 배수 → 평소/이 상황 막대 → 근거·대응·장면 */
function SitCard({ card, rank, cur, count, play }: { card: SituationCard; rank?: number; cur: boolean; count: number; play: () => void }) {
  const { row, move } = card;
  const up = row.lift > 1;
  const max = Math.max(card.basePerMin ?? 0, row.per_min ?? 0) || 1;
  const counter = move?.counter_summary ?? move?.counter_label;
  return (
    <li className={`scard${up ? "" : " less"}${cur ? " cur" : ""}`}>
      <p className="sc-k">
        <span>{card.dimName}</span>
        <span>{card.bucketLabel}</span>
        {rank && <b className="sc-rank num">{rank}</b>}
      </p>
      <div className="sc-move">
        <Cmd withText>{card.command}</Cmd>
        <span className={move?.name ? "sc-name" : "sc-name none"}>{move?.name ?? "이름 확인 중"}</span>
        {move?.hit_level && <span className="sc-lv">{move.hit_level}</span>}
      </div>
      <p className="sc-say">
        {card.dimName} <u>{card.bucketLabel}</u>일 때 평소보다 <b>{up ? "자주" : "덜"}</b> 씁니다
      </p>
      <p className="sc-big num">
        <b>{row.lift.toFixed(1)}배</b>
        {row.lift_ci && <span>범위 {row.lift_ci[0].toFixed(1)}~{row.lift_ci[1].toFixed(1)}배</span>}
      </p>
      {card.basePerMin != null && row.per_min != null && (
        <dl className="sc-cmp num">
          <dt>평소</dt>
          <dd><i className="base" style={{ width: `${(card.basePerMin / max) * 100}%` }} /></dd>
          <dd className="v">분당 {card.basePerMin.toFixed(2)}회</dd>
          <dt>이 상황</dt>
          <dd><i className="this" style={{ width: `${(row.per_min / max) * 100}%` }} /></dd>
          <dd className="v">분당 {row.per_min.toFixed(2)}회</dd>
        </dl>
      )}
      <p className="sc-foot">
        <span className="num">{row.n}회 관측</span>
        {counter && <span className="sc-ans"><em>대응</em>{counter}</span>}
        {count > 0 && <button className="linkbtn" type="button" onClick={play}>영상 장면 {count}개 재생</button>}
      </p>
    </li>
  );
}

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
    rawPick && pickDim && rowIndex.has(`${rawPick.move}|${rawPick.dim}|${rawPick.bucket}`) && bucketsFor(pickDim, playerKey).some((b) => b.key === rawPick.bucket) ? rawPick : null;
  // 주소의 칸 값은 사용 순위가 아니라 그 기술·상황 행이 있는지로 받는다(카드·참고 목록의 재생 단추와 같은 조건)

  // 카드: 믿을 만한 차이만 문장으로(더 자주 / 덜), 아래에 확실하지 않은 것 참고 목록
  const cards = useMemo(() => selectSituationCards(data, playerKey), [data, playerKey]);
  // 전체 표 펼침은 장면 선택과 따로 기억한다
  // - 처음 들어올 때 ?focus=(기술별 화면에서 넘어옴)나 카드에 없는 칸이 주소에 있으면 펼친 채 시작
  // - 들어온 뒤에는 카드에 없는 칸을 고를 때만 펼친다. 판을 닫으며 붙는 ?focus=로는 펼치지 않고, 접지도 않는다
  const pickOffCard = !!(pick && !isCurCard(cards, pick));
  const [tableOpen, setTableOpen] = useState(() => !!q.get("focus") || pickOffCard);
  useEffect(() => {
    if (pickOffCard) setTableOpen(true);
  }, [pickOffCard, pick?.move, pick?.dim, pick?.bucket]);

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

  if (player.data_note && !data.situational.rows.some((r) => r.player_key === playerKey))
    return <p className="state-msg">{player.data_note}</p>;

  const prepNames = dims.filter((d) => !d.available).map((d) => d.name);
  if (!dims.some((d) => d.available))
    return <p className="state-msg">상황별 분석은 준비 중입니다. 분석 데이터가 들어오면 이 자리에 표가 나옵니다.</p>;

  const status = selectDataStatus(data);
  const isCur = (r: SituationCard["row"]) => !!(pick && r.move_key === pick.move && r.dimension === pick.dim && r.bucket === pick.bucket);
  const playOf = (r: SituationCard["row"]) => {
    const p = { move: r.move_key, dim: r.dimension, bucket: r.bucket };
    return { count: sceneClips(data, playerKey, p).length, play: () => choose(p) };
  };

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
      <p className={`sit-status num${status.isSample || status.notice ? " sample" : ""}`}>
        {status.isSample && <b>샘플 데이터 · 실제 선수 기록이 아닙니다</b>}
        {status.notice && <b>{status.notice}</b>}
        <span>데이터 {status.versionText} · {status.generatedText} 만듦</span>
      </p>

      <section className="sit-cards" aria-labelledby="t-more">
        <h2 id="t-more" className="sect-h">더 자주 쓰는 상황 <span className="thin num">{cards.more.length}개</span></h2>
        {cards.more.length > 0 ? (
          <ol className="scards">
            {cards.more.map((c, i) => <SitCard key={`${c.row.move_key}|${c.row.dimension}|${c.row.bucket}`} card={c} rank={i + 1} cur={isCur(c.row)} {...playOf(c.row)} />)}
          </ol>
        ) : (
          <p className="none">평소보다 확실히 더 쓰는 상황은 아직 없습니다.</p>
        )}
      </section>

      {cards.less.length > 0 && (
        <section className="sit-cards" aria-labelledby="t-less">
          <h2 id="t-less" className="sect-h">덜 쓰는 상황 <span className="thin num">{cards.less.length}개</span></h2>
          <ol className="scards">
            {cards.less.map((c) => <SitCard key={`${c.row.move_key}|${c.row.dimension}|${c.row.bucket}`} card={c} cur={isCur(c.row)} {...playOf(c.row)} />)}
          </ol>
        </section>
      )}

      {cards.unsure.length > 0 && (
        <section className="sit-ref" aria-labelledby="t-ref">
          <h2 id="t-ref" className="sect-h">참고: 차이가 있어 보이지만 확실하지 않음</h2>
          <div className="scroll sref-wrap">
          <table className="sref num">
            <tbody>
              {cards.unsure.map((c) => {
                const { count, play } = playOf(c.row);
                return (
                  <tr key={`${c.row.move_key}|${c.row.dimension}|${c.row.bucket}`} className={isCur(c.row) ? "cur" : undefined}>
                    <th scope="row"><Cmd withText>{c.command}</Cmd>{c.move?.name && <span className="sr-name">{c.move.name}</span>}</th>
                    <td>{c.dimName} · {c.bucketLabel}</td>
                    <td className="r"><b>{c.row.lift.toFixed(1)}배</b></td>
                    <td className="r sub">{c.row.lift_ci ? `${c.row.lift_ci[0].toFixed(1)}~${c.row.lift_ci[1].toFixed(1)}배` : ""}</td>
                    <td className="r sub">{c.row.n}회</td>
                    <td className="r">{count > 0 && <button className="linkbtn" type="button" onClick={play}>장면 {count}개</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </section>
      )}

      <details className="sit-all" open={tableOpen} onToggle={(e) => setTableOpen(e.currentTarget.open)}>
      <summary>전체 표 보기 <span className="thin">기술 × 상황, 칸마다 평소 대비 배수</span></summary>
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
      </details>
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
              {hasMoveDetail(data, playerKey, pick.move) && (
                <Link className="linkbtn sp-more" href={`/players/${playerKey}?move=${encodeURIComponent(pick.move)}`}>이 기술 자세히 보기</Link>
              )}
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
