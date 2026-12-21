"use client";

/** 선수 분석 화면 (03 화면: /players/[playerKey]) */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useActiveData } from "./ActiveDataProvider";
import { Cmd } from "./Cmd";
import { ClipPlayer } from "./ClipPlayer";
import { MemoBox } from "./MemoBox";
import { useSession } from "./MeProvider";
import type { AnalysisData } from "@/data/schema";
import { counterConflict, extraTags, guardKind, punishLine, showFrame, showStartup, stepHint } from "@/data/frames";
import {
  hasMoveDetail,
  RESULT_LABEL,
  bucketLabel,
  bucketsFor,
  clipPlayback,
  emptyFilter,
  fmtClock,
  moveOf,
  patternOf,
  selectClipContext,
  selectClips,
  selectComparePeers,
  selectDataStatus,
  selectDimensions,
  selectMoveRank,
  selectTopSituations,
  usageOf,
  type ClipFilter,
} from "@/data/selectors";

const RANK_DEFAULT = 6;

export function PlayerView({ playerKey }: { playerKey: string }) {
  const { state } = useActiveData();
  if (state.status === "loading") return <p className="state-msg">불러오는 중</p>;
  if (state.status === "empty") return <p className="state-msg">아직 데이터가 없습니다. 관리자가 데이터를 올리면 여기에 나옵니다.</p>;
  if (state.status === "error") return <p className="state-msg">분석 데이터를 받지 못했습니다.</p>;
  return <Loaded data={state.data} playerKey={playerKey} />;
}

function Loaded({ data, playerKey }: { data: AnalysisData; playerKey: string }) {
  const router = useRouter();
  const q = useSearchParams();
  const player = data.players.find((p) => p.player_key === playerKey);
  const rank = useMemo(() => selectMoveRank(data, playerKey), [data, playerKey]);
  const [showAll, setShowAll] = useState(false);
  const [filter, setFilter] = useState<ClipFilter>(emptyFilter);

  // 주소 상태: ?move=&clip=. 없거나 틀린 값은 조용히 1위 기술로
  const moveKey = q.get("move") && hasMoveDetail(data, playerKey, q.get("move")!) ? (q.get("move") as string) : rank[0]?.usage.move_key;
  const clips = useMemo(() => (moveKey ? selectClips(data, playerKey, moveKey, filter) : []), [data, playerKey, moveKey, filter]);
  const clipId = clips.some((c) => c.clip_id === q.get("clip")) ? q.get("clip") : clips[0]?.clip_id;
  const clipIdx = clips.findIndex((c) => c.clip_id === clipId);
  const clip = clipIdx >= 0 ? clips[clipIdx] : undefined;
  const [queue, setQueue] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);

  useEffect(() => setFilter(emptyFilter), [playerKey, moveKey]);

  const go = (m: string | undefined, c?: string, keepQueue = false) => {
    const sp = new URLSearchParams();
    if (m) sp.set("move", m);
    if (c) sp.set("clip", c);
    if (!keepQueue) setQueue(false);
    router.replace(`/players/${playerKey}?${sp}`, { scroll: false });
    // 세로 화면은 칸이 위아래로 쌓여, 고른 뒤 제목·영상이 화면 밖에 있을 수 있다
    if (!keepQueue && typeof window !== "undefined" && window.matchMedia("(max-width: 959px)").matches) {
      requestAnimationFrame(() => document.querySelector(".pv-title")?.scrollIntoView({ block: "start", behavior: "smooth" }));
    }
  };

  if (!player) {
    return (
      <div className="state-msg">
        <p>이 선수는 지금 데이터에 없습니다.</p>
        <Link className="btn" href="/">상대 요약으로</Link>
      </div>
    );
  }

  if (!rank.length) return <p className="state-msg">{player.data_note ?? "이 선수의 기술 분석이 아직 없습니다."}</p>;

  const move = moveOf(data, playerKey, moveKey!);
  // 모두 그리고, 넓은 화면에서 접힌 줄만 CSS로 숨긴다(세로 화면의 가로 기술 줄은 늘 전체)
  const maxPr = Math.max(...rank.map((r) => r.usage.ci90[1]), 0.01);
  const playback = clip ? clipPlayback(data, clip) : null;

  /*
   * 세 칸 작업면 (12/3): 왼쪽 = 기술 고르기, 가운데 = 영상과 장면, 오른쪽 = 우리 대응과 근거.
   * 태블릿 가로 한 화면에 셋이 다 보이고, 칸마다 따로 내려 본다. 탭으로 숨기던 대응을 늘 보이게 꺼냈다.
   */
  return (
    <div className="ws pv">
      <h1 className="vh">{player.name} {player.character_name} 기술 분석</h1>

      <section className="pane pv-list" aria-labelledby="t-rank">
        <div className="pane-h">
          <h2 id="t-rank">기술 순위</h2>
          <span>라운드당 횟수</span>
        </div>
        <ol className="rank" key={playerKey}>
          {rank.map((r, i) => {
            const on = r.usage.move_key === moveKey;
            return (
              <li key={r.usage.move_key} className={!showAll && i >= RANK_DEFAULT ? "folded" : undefined}>
                <button
                  type="button"
                  className={`rank-row${on ? " cur" : ""}${r.usage.low_sample ? " low" : ""}`}
                  aria-pressed={on}
                  onClick={() => go(r.usage.move_key)}
                >
                  <span className="rk num">{r.rank}</span>
                  <span className="rc"><Cmd withText>{r.command}</Cmd></span>
                  <span className="pr num">{r.usage.per_round.toFixed(2)}</span>
                  <span className="bar" aria-hidden="true">
                    <i style={{ width: `${(r.usage.per_round / maxPr) * 100}%` }} />
                    <b style={{ left: `${(r.usage.ci90[0] / maxPr) * 100}%`, width: `${((r.usage.ci90[1] - r.usage.ci90[0]) / maxPr) * 100}%` }} />
                  </span>
                  <span className="ev num">
                    {r.usage.count}회{r.move?.is_main && <b> · 주력</b>}{on && ` · ${r.usage.ci90[0].toFixed(2)}~${r.usage.ci90[1].toFixed(2)} 사이`}
                    {r.usage.low_sample && " · 표본 적음"}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {rank.length > RANK_DEFAULT && (
          <button className="linkbtn pane-more" type="button" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "접기" : `나머지 ${rank.length - RANK_DEFAULT}개 더 보기`}
          </button>
        )}
        <PlayerSits data={data} playerKey={playerKey} />
        <p className="pane-foot num">
          영상 {player.videos} · 경기 {player.matches} · 라운드 {player.rounds} 기준
          <br />
          <span className="ci-key" aria-hidden="true" /> 막대 양끝 = 있을 만한 범위 <span className="nw">· 짧을수록 확실</span>
          <br />
          {(() => { const st = selectDataStatus(data); return `데이터 ${st.versionText}${st.isSample ? " · 샘플" : ""} · ${st.generatedText} 만듦${st.notice ? ` · ${st.notice}` : ""}`; })()}
        </p>
      </section>

      {/* 가운데: 고른 기술 → 영상 → 읽을 정보(대응이 맨 앞) */}
      <section className="pane pv-stage" aria-label="영상과 대응">
        {move && (
          <header className="pv-title enter" key={`t-${move.move_key}`}>
            <h2>
              <Cmd>{move.command}</Cmd>
              <span className="pv-cmdtxt">{move.command}</span>
              {move.name && <span className="move-name">{move.name}</span>}
            </h2>
            {/* 이 화면의 답: 기술 이름과 한 줄로(빈도·주력은 왼쪽 순위 줄에 이미 있어 뺐다) */}
            <AnswerStrip data={data} move={move} compact key={`a-${move.move_key}`} />
          </header>
        )}
        {clip && playback ? (
          <ClipPlayer
            key={playback.youtubeId ?? "none"}
            clip={playback}
            loop={!queue}
            onEnded={() => {
              if (queue && clipIdx < clips.length - 1) go(moveKey, clips[clipIdx + 1].clip_id, true);
              else setQueue(false);
            }}
            extra={
              <span className="stepper">
                <button className="btn" type="button" aria-label="이전 장면" disabled={clipIdx <= 0} onClick={() => go(moveKey, clips[clipIdx - 1].clip_id)}>이전 장면</button>
                <button className="btn" type="button" aria-label="다음 장면" disabled={clipIdx >= clips.length - 1} onClick={() => go(moveKey, clips[clipIdx + 1].clip_id)}>다음 장면</button>
              </span>
            }
          />
        ) : (
          <div className="cp-stage"><div className="cp-unplay"><p>{filterActive(filter) ? "조건에 맞는 장면이 없습니다." : "이 기술은 재생할 장면이 없습니다."}</p>{filterActive(filter) && <button className="btn" type="button" onClick={() => setFilter(emptyFilter)}>조건 풀기</button>}</div></div>
        )}

        {move && (
          <div className="pv-info enter" key={`i-${move.move_key}`}>
            <div className="pv-col">
              <Counter data={data} move={move} />
              <PatternBox data={data} playerKey={playerKey} moveKey={move.move_key} />
            </div>
            <div className="pv-col">
              <MoveDetail data={data} move={move} />
              <TopSituations data={data} playerKey={playerKey} moveKey={move.move_key} />
              <Compare data={data} playerKey={playerKey} moveKey={move.move_key} />
              <MemoBox playerKey={playerKey} moveKey={move.move_key} clipId={clip?.clip_id} clipLabel={clip ? `장면 ${clipIdx + 1}` : undefined} />
            </div>
          </div>
        )}
      </section>

      {/* 오른쪽: 장면 목록. 영상을 넘기는 도구라 영상 바로 옆에 */}
      <aside className="pane pv-scenes" aria-label="장면 목록">
        <div className="clips-h">
          <h3>장면 <span className="num">{clips.length ? `${clipIdx + 1} / ${clips.length}` : 0}</span>{filterActive(filter) && <span className="sub"> · 조건 적용</span>}</h3>
          <button className={`btn sm${filterOpen || filterActive(filter) ? " on" : ""}`} type="button" aria-expanded={filterOpen} onClick={() => setFilterOpen((v) => !v)}>
            조건{filterCount(filter) > 0 && ` ${filterCount(filter)}`}
          </button>
          {clips.length > 1 && (
            <button
              className={`btn sm${queue ? " on" : ""}`}
              type="button"
              aria-pressed={queue}
              onClick={() => { if (queue) setQueue(false); else { setQueue(true); go(moveKey, clipId ?? clips[0].clip_id, true); } }}
            >
              {queue ? "연속 재생 끄기" : "연속 재생"}
            </button>
          )}
        </div>
        {filterOpen && <ClipFilterBar data={data} playerKey={playerKey} filter={filter} setFilter={setFilter} />}
        <ClipList data={data} clips={clips} current={clipId ?? undefined} onPick={(c) => go(moveKey, c)} />
      </aside>
    </div>
  );
}

/** 이 기술을 평소보다 많이 쓰는 상황. 누르면 상황별 분석의 그 칸으로 */
function TopSituations({ data, playerKey, moveKey }: { data: AnalysisData; playerKey: string; moveKey: string }) {
  const rows = selectTopSituations(data, playerKey, moveKey).filter((r) => (r.lift ?? 0) > 1).slice(0, 3);
  return (
    <section className="sect">
      <h3 className="sect-h">이 기술을 더 자주 쓰는 상황</h3>
      {!rows.length ? (
        <p className="none">평소와 뚜렷하게 다른 상황이 없습니다.</p>
      ) : (
        <ul className="sits">
          {rows.map((r) => {
            const l = bucketLabel(data, r.dimension, r.bucket, playerKey);
            return (
              <li key={`${r.dimension}|${r.bucket}`}>
                <Link href={`/situations/${playerKey}?${new URLSearchParams({ move: moveKey, dim: r.dimension, bucket: r.bucket })}`}>
                  <span>{l.dimName} <b>{l.bucketLabel}</b></span>
                  <span className="num"><b>{r.lift?.toFixed(1)}배</b> <small>{r.n}회</small></span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** 왼쪽 칸 아래: 이 선수가 어떤 기술이든 평소보다 많이 쓰는 상황 3개. 누르면 상황별 표의 그 칸으로 */
function PlayerSits({ data, playerKey }: { data: AnalysisData; playerKey: string }) {
  const rows = selectTopSituations(data, playerKey).filter((r) => (r.lift ?? 0) > 1).slice(0, 3);
  if (!rows.length) return null;
  return (
    <section className="sect pv-sits">
      <h3 className="sect-h">이 선수가 더 자주 쓰는 상황</h3>
      <ul className="sits">
        {rows.map((r) => {
          const l = bucketLabel(data, r.dimension, r.bucket, playerKey);
          const cmd = moveOf(data, playerKey, r.move_key)?.command ?? r.move_key;
          return (
            <li key={`${r.move_key}|${r.dimension}|${r.bucket}`}>
              <Link href={`/situations/${playerKey}?${new URLSearchParams({ move: r.move_key, dim: r.dimension, bucket: r.bucket })}`}>
                <span><Cmd withText>{cmd}</Cmd><br />{l.dimName} <b>{l.bucketLabel}</b></span>
                <span className="num"><b>{r.lift?.toFixed(1)}배</b></span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const filterCount = (f: ClipFilter) => (f.reviewedOnly ? 1 : 0) + (f.videoEvent ? 1 : 0) + Object.values(f.dims).filter(Boolean).length;
const filterActive = (f: ClipFilter) => filterCount(f) > 0;

function ClipFilterBar({ data, playerKey, filter, setFilter }: { data: AnalysisData; playerKey: string; filter: ClipFilter; setFilter: (f: ClipFilter) => void }) {
  const dims = selectDimensions(data).filter((d) => d.available);
  const events = [...new Set(data.videos.map((v) => v.event_name))];
  return (
    <div className="filters" role="group" aria-label="장면 조건">
      <label className="chk">
        <input type="checkbox" checked={filter.reviewedOnly} onChange={(e) => setFilter({ ...filter, reviewedOnly: e.target.checked })} />
        검수한 장면만
      </label>
      {dims.map((d) => (
        <label key={d.key}>
          {d.name}
          <select className="t" value={filter.dims[d.key] ?? ""} onChange={(e) => setFilter({ ...filter, dims: { ...filter.dims, [d.key]: e.target.value } })}>
            <option value="">전체</option>
            {bucketsFor(d, playerKey).map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
          </select>
        </label>
      ))}
      <label className="wide">
        대회
        <select className="t" value={filter.videoEvent} onChange={(e) => setFilter({ ...filter, videoEvent: e.target.value })}>
          <option value="">전체</option>
          {events.map((ev) => <option key={ev} value={ev}>{ev}</option>)}
        </select>
      </label>
      {filterActive(filter) && <button className="linkbtn" type="button" onClick={() => setFilter(emptyFilter)}>조건 풀기</button>}
    </div>
  );
}

/** 장면 목록: 한 줄에 번호·대회·라운드·시각, 아래 줄에 상황·결과 */
function ClipList({ data, clips, current, onPick }: { data: AnalysisData; clips: AnalysisData["clips"]; current?: string; onPick: (id: string) => void }) {
  if (!clips.length) return null;
  const cols = selectDimensions(data).filter((d) => d.available).slice(0, 2);
  return (
    <ol className="clist num">
      {clips.map((c, i) => {
        const v = data.videos.find((x) => x.video_key === c.video_key);
        const ctx = selectClipContext(data, c);
        const p = clipPlayback(data, c);
        const on = c.clip_id === current;
        const facts = [...cols.map((col) => ctx.find((x) => x.key === col.key)?.value).filter(Boolean), null].filter(Boolean);
        return (
          <li key={c.clip_id}>
            <button type="button" className={on ? "cur" : undefined} aria-current={on} onClick={() => onPick(c.clip_id)}>
              <span className="ci">{i + 1}</span>
              <span className="ct" title={`${v?.event_name ?? ""}${c.round_label ? ` · ${c.round_label}` : ""}`}>{v?.event_name}{c.round_label && ` · ${c.round_label}`}</span>
              <span className="cc">{fmtClock(p.moveStart)}</span>
              <span className="cf">
                {facts.join(" · ")}
                {!p.playable && <em> · 앱 재생 불가</em>}
              </span>
              {c.result && <span className="cv">{RESULT_LABEL[c.result]}</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}


function MoveDetail({ data, move }: { data: AnalysisData; move: NonNullable<ReturnType<typeof moveOf>> }) {
  void data;
  const f = (v: string | null) => v ?? "—";
  return (
    <section className="sect">
      <h3 className="sect-h">프레임 <small>상대 기술 기준</small></h3>
      <dl className="frames num">
        <div><dt>판정</dt><dd>{f(move.hit_level)}</dd></div>
        <div><dt>발생</dt><dd>{showStartup(move.startup)}</dd></div>
        <div className={guardKind(move.on_block) === "punish" ? "punish" : undefined}>
          <dt>가드</dt><dd>{f(move.on_block)}</dd>{guardKind(move.on_block) === "punish" && <p className="fr-pun">확반</p>}
        </div>
        <div><dt>히트</dt><dd>{showFrame(move.on_hit)}</dd></div>
        <div><dt>카운터</dt><dd>{showFrame(move.on_counter)}</dd></div>
      </dl>
      {(extraTags(move.tags).length > 0 || move.frame_source || move.demo) && (
        <p className="sect-note">
          {[extraTags(move.tags).join(" · "), move.frame_source && `출처: ${move.frame_source}`].filter(Boolean).join(" · ")}
          {move.demo && (
            <>
              {" · "}
              <a href={`https://www.youtube.com/watch?v=${move.demo.youtube_id}&t=${Math.floor(move.demo.start_sec)}s`} target="_blank" rel="noopener noreferrer">시연 영상</a>
            </>
          )}
        </p>
      )}
    </section>
  );
}

/** 제목 아래 대응 한 줄: 무엇을 하면 되나 + 확반. 확반의 가드 숫자는 프레임 표와 같은 on_block에서 */
export function AnswerStrip({ data, move, children, compact = false }: { data: AnalysisData; move: NonNullable<ReturnType<typeof moveOf>>; children?: ReactNode; /** 기술 제목 옆 한 줄 배치: 이름표를 줄 안으로 */ compact?: boolean }) {
  const head = move.counter_summary ?? move.counter_label;
  const pun = punishLine(move.punish, move.on_block);
  // 데이터 확인용 경고는 코치·관리자에게만(선수에게는 검수 문구가 필요 없다)
  const { me } = useSession();
  const warn = me.role !== "player" ? counterConflict(head, move.on_block) : null;
  return (
    <section className={`pv-answer enter${compact ? " compact" : ""}`} aria-label={`${data.meta.self.character_name} 대응`}>
      {!compact && <p className="pa-k">{data.meta.self.character_name} 대응</p>}
      <p className="pa-line">
        {compact && <span className="pa-k">대응</span>}
        <b className={head ? undefined : "none"} title={head ?? undefined}>{head ?? "아직 정리 안 됨"}</b>
        {pun && (
          <span className={`pa-pun ${pun.kind}`}>
            <em>{pun.label}</em>
            {pun.move && <Cmd withText>{pun.move}</Cmd>}
            <span className="num">{pun.guard}</span>
          </span>
        )}
        {warn && <span className="pa-warn">{warn} · 데이터 확인</span>}
      </p>
      {children && <div className="pa-act">{children}</div>}
    </section>
  );
}

/** 영상 아래: 대응을 풀어 쓴 것(피할 방향·앉아 피하기·요령) */
function Counter({ data, move }: { data: AnalysisData; move: NonNullable<ReturnType<typeof moveOf>> }) {
  // 확정반격은 제목 아래 대응 줄에 있어 여기서는 뺀다
  const lines = [
    ["피할 방향", move.evade],
    ["앉기", move.duck],
  ].filter(([, v]) => v) as [string, string][];
  const hint = stepHint(move.evade);
  return (
    <section className="sect answer">
      <h3 className="sect-h">{data.meta.self.character_name} 대응 자세히</h3>
      {!lines.length && !move.counter_tip ? (
        <p className="none">자세한 대응은 아직 정리 안 됨</p>
      ) : (
        <>
          {lines.length > 0 && <dl className="kv">{lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}{k === "피할 방향" && hint && <small className="hint"> {hint}</small>}</dd></div>)}</dl>}
          {move.counter_tip && <p className="sect-note">{move.counter_tip}</p>}
        </>
      )}
    </section>
  );
}

function PatternBox({ data, playerKey, moveKey }: { data: AnalysisData; playerKey: string; moveKey: string }) {
  const pt = patternOf(data, playerKey, moveKey);
  const u = usageOf(data, playerKey, moveKey);
  if (!pt) return (<section className="sect"><h3 className="sect-h">사용 패턴</h3><p className="none">준비 중</p></section>);
  const max = Math.max(...pt.timing_bins.map((b) => b.share), 0.01);
  return (
    <section className="sect">
      <h3 className="sect-h">사용 패턴</h3>
      {pt.timing_bins.length > 0 && (
        <>
          <p className="sect-note">라운드 시작 뒤 쓴 시점(초){u && ` · ${u.count}회`}</p>
          <div className="tbars" role="img" aria-label={pt.timing_bins.map((b) => `${b.label} ${Math.round(b.share * 100)}%`).join(", ")}>
            {pt.timing_bins.map((b) => (
              <span key={b.label} className={b.share === max ? "top" : undefined}><i style={{ height: `${(b.share / max) * 100}%` }} /><small>{b.label.replace(/초/g, "").replace(/~\d+$/, "")}</small></span>
            ))}
          </div>
        </>
      )}
      {pt.repeat_rate !== null && (
        <p className="pt-line num">
          {data.meta.display.repeat_window_label ?? "짧은 시간"} 안에 다시 씀 <b>{Math.round(pt.repeat_rate * 100)}%</b>
          {pt.repeat_count !== null && u && <span className="sub"> ({pt.repeat_count}/{u.count})</span>}
        </p>
      )}
      {pt.next_moves.length > 0 && (
        <div className="pt-next">
          <p className="sect-note">이 기술 다음에 쓴 기술</p>
          <ul>
            {pt.next_moves.map((n) => (
              <li key={n.command} className="num">
                <Cmd withText>{n.command}</Cmd>
                <span className="pt-bar" aria-hidden="true"><i style={{ width: `${Math.round(n.share * 100)}%` }} /></span>
                <b>{Math.round(n.share * 100)}%</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      {pt.summary && <p className="sect-note">{pt.summary}</p>}
    </section>
  );
}

function Compare({ data, playerKey, moveKey }: { data: AnalysisData; playerKey: string; moveKey: string }) {
  const peers = selectComparePeers(data, playerKey);
  const [pick, setPick] = useState(peers[0]?.player_key ?? "");
  useEffect(() => setPick(peers[0]?.player_key ?? ""), [playerKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!peers.length) return null;
  const me = data.players.find((p) => p.player_key === playerKey)!;
  const other = peers.find((p) => p.player_key === pick) ?? peers[0];
  const a = usageOf(data, playerKey, moveKey);
  const b = usageOf(data, other.player_key, moveKey);
  const max = Math.max(a?.per_round ?? 0, b?.per_round ?? 0, 0.01);
  const row = (name: string, u: typeof a) => (
    <div className="cmp-row num">
      <span>{name}</span>
      {u ? (<><span className="cbar"><i style={{ width: `${(u.per_round / max) * 100}%` }} /></span><b>{u.per_round.toFixed(2)}</b></>) : <span className="none">기록 없음</span>}
    </div>
  );
  return (
    <section className="sect">
      <h3 className="sect-h">같은 {me.character_name} 선수와 비교</h3>
      {peers.length > 1 && (
        <label className="inline-sel">비교할 선수
          <select className="t" value={other.player_key} onChange={(e) => setPick(e.target.value)}>
            {peers.map((p) => <option key={p.player_key} value={p.player_key}>{p.name}</option>)}
          </select>
        </label>
      )}
      {row(me.name, a)}
      {row(other.name, b)}
      <p className="sect-note">라운드당 횟수</p>
    </section>
  );
}

