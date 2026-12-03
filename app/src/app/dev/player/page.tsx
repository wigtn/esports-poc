"use client";

/**
 * 개발용: 유튜브 구간 재생 시험 (Phase 2). 실제 대회 영상 ID와 시각을 넣어 구간·속도·오류·시작 앞당김을 본다.
 * 12/8 전달본에서는 이 화면을 뺀다.
 */
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ClipPlayer, type ClipSource } from "@/components/ClipPlayer";
import { useActiveData } from "@/components/ActiveDataProvider";
import { clipPlayback, moveOf } from "@/data/selectors";

function Inner() {
  const q = useSearchParams();
  const { state } = useActiveData();
  const [id, setId] = useState(q.get("v") ?? "");
  const [moveAt, setMoveAt] = useState(Number(q.get("t") ?? 60));
  const [log, setLog] = useState<string[]>([]);
  const [pick, setPick] = useState(0);

  const manual: ClipSource | null = useMemo(
    () =>
      id
        ? {
            youtubeId: id,
            playable: true,
            start: Math.max(0, moveAt - 3),
            end: moveAt + 4,
            moveStart: moveAt,
            sourceUrl: `https://www.youtube.com/watch?v=${id}&t=${Math.floor(Math.max(0, moveAt - 3))}s`,
          }
        : null,
    [id, moveAt],
  );

  const sample = state.status === "success" ? state.data.clips.slice(0, 12) : [];
  const sampleClip = state.status === "success" && sample[pick] ? clipPlayback(state.data, sample[pick]) : null;
  const clip = manual ?? sampleClip;

  return (
    <section>
      <div className="sec-h">
        <h1 className="page-title">구간 재생 시험</h1>
        <span className="sub">개발용 · 기술 시작 3초 전 ~ 4초 후</span>
      </div>
      <div className="dev-form">
        <label>
          유튜브 영상 ID
          <input className="t" value={id} onChange={(e) => setId(e.target.value.trim())} placeholder="11자" />
        </label>
        <label>
          기술 시작(초)
          <input className="t" type="number" step="0.1" value={moveAt} onChange={(e) => setMoveAt(Number(e.target.value))} />
        </label>
        {state.status === "success" && (
          <label>
            샘플 클립 (가짜 영상 ID라 오류 화면 시험용)
            <select className="t" value={pick} onChange={(e) => { setId(""); setPick(Number(e.target.value)); }}>
              {sample.map((c, i) => (
                <option key={c.clip_id} value={i}>
                  {c.clip_id} · {moveOf(state.data, c.player_key, c.move_key)?.command} · {c.video_key}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="dev-grid">
        {clip && (
          <ClipPlayer
            key={`${clip.youtubeId}`}
            clip={clip}
            title={manual ? `영상 ${id}` : sample[pick]?.clip_id}
            onError={(e) => setLog((l) => [`${new Date().toLocaleTimeString("ko-KR")} 오류 ${e.code ?? "-"} (${e.kind}) ${e.youtubeId}`, ...l].slice(0, 20))}
          />
        )}
        <div>
          <h2 className="sub">재생 오류 기록</h2>
          <ul className="dev-log num">{log.length ? log.map((x, i) => <li key={i}>{x}</li>) : <li>없음</li>}</ul>
        </div>
      </div>
    </section>
  );
}

export default function DevPlayerPage() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
