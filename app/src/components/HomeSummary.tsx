"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useActiveData } from "./ActiveDataProvider";
import { Cmd } from "./Cmd";
import { useSession } from "./MeProvider";
import { selectDataStatus, selectHomeSummary } from "@/data/selectors";
import { counterConflict, guardKind } from "@/data/frames";

const fmt = (n: number, digits = 2) => n.toFixed(digits);

/** 홈 요약표 (03 화면: /, FR-001·013·014) */
export function HomeSummary() {
  const { state, reload } = useActiveData();
  const { me } = useSession();
  const checker = me.role !== "player"; // 데이터 확인 경고는 코치·관리자만
  // 0.3초 안에 끝나면 회색 막대를 띄우지 않는다 (03 공통 규칙)
  const [showSkel, setShowSkel] = useState(false);
  useEffect(() => {
    if (state.status !== "loading") return setShowSkel(false);
    const t = setTimeout(() => setShowSkel(true), 300);
    return () => clearTimeout(t);
  }, [state.status]);

  const summary = state.status === "success" ? selectHomeSummary(state.data) : null;
  const status = state.status === "success" ? selectDataStatus(state.data) : null;

  return (
    <section className="home" aria-labelledby="t-home">
      <h1 id="t-home" className="vh">상대 요약</h1>
      {status && summary && (
        <p className="home-meta num">
          {summary.totals && <span>영상 {summary.totals.videos} · 경기 {summary.totals.matches} · 라운드 {summary.totals.rounds} 기준</span>}
          <span>데이터 {status.versionText}{status.isSample && " · 샘플"} · {status.generatedText} 만듦</span>
          {status.notice && <b className="notice">{status.notice}</b>}
          {status.pendingNames.length > 0 && <span>준비 중인 상황: {status.pendingNames.join(", ")}</span>}
        </p>
      )}

      {state.status === "loading" && showSkel && (
        <div className="skel-table" aria-label="불러오는 중">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="skel-row">
              {Array.from({ length: 4 }, (_, j) => (
                <span key={j} className="skel" />
              ))}
            </div>
          ))}
        </div>
      )}

      {state.status === "empty" && (
        <p className="state-msg">아직 데이터가 없습니다. 관리자가 데이터를 올리면 여기에 나옵니다.</p>
      )}

      {state.status === "error" && (
        <div className="state-msg">
          <p>
            {state.kind === "schema"
              ? "데이터 형식이 맞지 않습니다. 관리자에게 알리세요."
              : "분석 데이터를 받지 못했습니다."}
          </p>
          <button className="btn" type="button" onClick={reload}>
            다시 시도
          </button>
        </div>
      )}

      {summary && (
        <table className={`sum num${checker ? " checker" : ""}`}>
          <thead>
            <tr>
              <th scope="col">선수</th>
              <th scope="col">
                많이 쓰는 기술과 {state.status === "success" ? `${state.data.meta.self.character_name} 대응` : "대응"}
              </th>
              <th scope="col">더 자주 쓰는 상황</th>
            </tr>
          </thead>
          <tbody>
            {summary.rows.map((r) => (
              <tr key={r.player.player_key}>
                <th scope="row">
                  <Link className="pn" href={`/players/${r.player.player_key}`}>
                    {r.player.name}
                  </Link>
                  <span className="ch">{r.player.character_name}</span>
                  <span className="c">라운드 {r.player.rounds} · 분석한 사용 {r.evidence}회</span>
                </th>
                <td data-l="많이 쓰는 기술">
                  {r.top3.length ? (
                    <ol className="top3">
                      <li className="top3-h" aria-hidden="true">
                        <span>기술</span><span>판정</span><span className="r">라운드당</span><span>횟수</span><span>대응</span><span>가드</span>
                      </li>
                      {r.top3.map((t) => (
                        <li key={t.moveKey} className={t.lowSample ? "low" : undefined}>
                          <Link href={`/players/${r.player.player_key}?move=${encodeURIComponent(t.moveKey)}`} aria-label={`${r.player.name} ${t.command} 기술 분석`}>
                            <Cmd withText>{t.command}</Cmd>
                            <span className={`hl${/하단/.test(t.hitLevel ?? "") ? " low" : ""}`}>{t.hitLevel?.split(/[,\s]+/)[0] ?? "—"}</span>
                            <span className="pr">{fmt(t.perRound)}</span>
                            <span className="c">{t.count}회{t.lowSample && " · 표본 적음"}</span>
                            <span className={t.counter ? "ans" : "ans none"} title={t.counter ?? undefined}>{t.counter ?? "대응 정리 전"}</span>
                            <span className={guardKind(t.onBlock) === "punish" ? "gd pun" : "gd"} title={guardKind(t.onBlock) === "punish" ? "확반 가능" : undefined}>
                              {t.onBlock ?? "—"}{guardKind(t.onBlock) === "punish" && <small> 확반</small>}
                              {checker && counterConflict(t.counter, t.onBlock) && <small className="warn" title={counterConflict(t.counter, t.onBlock) ?? undefined}> · 확인</small>}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="none">{r.player.data_note ?? "기술 분석 전"}</div>
                  )}
                </td>
                <td data-l="더 자주 쓰는 상황">
                  {r.topSituation ? (
                    <Link
                      className="sitlink"
                      href={`/situations/${r.player.player_key}?${new URLSearchParams({ move: r.topSituation.moveKey, dim: r.topSituation.dimension, bucket: r.topSituation.bucket })}`}
                    >
                      <Cmd withText>{r.topSituation.command}</Cmd>
                      <span className="d">
                        {r.topSituation.dimName} {r.topSituation.bucketLabel}일 때 <span className="nw">평소의 <b>{fmt(r.topSituation.lift, 1)}배</b> <span className="c">{r.topSituation.n}회</span></span>
                      </span>
                    </Link>
                  ) : (
                    <div className="none">{r.hasSituational ? "평소와 뚜렷한 차이 없음" : r.player.data_note ? "데이터 부족" : "준비 중"}</div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

    </section>
  );
}
