"use client";

/**
 * 유튜브 구간 재생 (FR-008, 009, 022, 023)
 * - 공식 IFrame API만 쓴다. 영상을 내려받거나 저장하지 않는다.
 * - 플레이어 위에 아무것도 겹치지 않는다(약관 III.I.4·6). 조작 단추와 진행 막대는 플레이어 아래에 둔다.
 * - endSeconds는 seekTo 뒤 풀리므로 구간 끝은 100ms마다 재생 위치를 보고 직접 처리한다.
 */

/** 이 탭에서 마지막으로 고른 재생 속도. 새 장면의 플레이어가 만들어질 때 다시 맞춘다 */
let lastRate = 1;
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<any> | null = null;
function loadYouTubeApi(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("server"));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    s.onerror = () => {
      apiPromise = null;
      reject(new Error("api"));
    };
    document.head.appendChild(s);
  });
  return apiPromise;
}

export type ClipSource = {
  youtubeId: string | null;
  playable: boolean;
  start: number;
  end: number;
  moveStart: number;
  sourceUrl: string | null;
  clipId?: string;
  videoKey?: string;
};

export type PlayerHandle = {
  toggle: () => void;
  cycleSpeed: () => void;
  toggleLoop: () => void;
  toMoveStart: () => void;
  /** 그 시각(유튜브 시각)부터 다시 재생 */
  playFrom: (sec: number) => void;
};

export type PlaybackErrorKind = "unavailable" | "blocked" | "retry" | "api";

const SPEEDS = [0.25, 0.5, 1] as const;

/** 유튜브 오류 번호 → 화면 처리 (FR-023) */
function classify(code: number): PlaybackErrorKind {
  if (code === 100) return "unavailable"; // 삭제·비공개
  if (code === 101 || code === 150) return "blocked"; // 외부 재생 막힘
  return "retry"; // 2·5·153 등 설정·재생 문제
}

const ERROR_TEXT: Record<PlaybackErrorKind, string> = {
  unavailable: "영상을 찾을 수 없습니다. 삭제되었거나 비공개로 바뀐 영상입니다.",
  blocked: "이 영상은 앱 안에서 재생할 수 없습니다.",
  retry: "영상을 재생하지 못했습니다.",
  api: "유튜브 플레이어를 불러오지 못했습니다.",
};

export function ClipPlayer({
  clip,
  title,
  loop: loopProp = true,
  onError,
  onEnded,
  extra,
  handleRef,
  onStatus,
  hideControls = false,
  stopAt,
  onStop,
}: {
  clip: ClipSource;
  title?: string;
  loop?: boolean;
  /** playback_errors 기록용 (Phase 3에서 서버로 보냄) */
  onError?: (info: { youtubeId: string | null; code: number | null; kind: PlaybackErrorKind }) => void;
  /** 연속 재생(FR-011)에서 다음 클립으로 */
  onEnded?: () => void;
  /** 조작 줄 끝에 붙는 단추 (이전·다음 클립, 연습 목록에 담기 등) */
  extra?: ReactNode;
  /** 키보드 조작용 (함께 보기 FR-015) */
  handleRef?: { current: PlayerHandle | null };
  onStatus?: (s: { rate: number; loop: boolean; playing: boolean }) => void;
  /** 함께 보기처럼 조작 단추를 화면 아래 키 안내로 대신할 때 */
  hideControls?: boolean;
  /** 퀴즈: 이 시각(유튜브 시각)에 멈추고 onStop을 부른다. 오차 100ms 이하 */
  stopAt?: number;
  onStop?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const clipRef = useRef(clip);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<{ kind: PlaybackErrorKind; code: number | null } | null>(null);
  const [now, setNow] = useState(clip.start);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(loopProp);
  const [rate, setRate] = useState(1);
  const [rates, setRates] = useState<number[]>([1]);
  const [attempt, setAttempt] = useState(0);
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const stopRef = useRef<{ at?: number; fired: boolean; cb?: () => void }>({ fired: false });
  stopRef.current.at = stopAt;
  stopRef.current.cb = onStop;

  const fail = useCallback(
    (kind: PlaybackErrorKind, code: number | null) => {
      setError({ kind, code });
      onError?.({ youtubeId: clipRef.current.youtubeId, code, kind });
      // 재생 오류는 관리자 화면에서 영상별로 보도록 서버에 남긴다 (실패해도 화면은 그대로)
      const c = clipRef.current;
      if (code !== null && c.clipId && c.videoKey)
        void fetch("/api/playback-errors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clipId: c.clipId, videoKey: c.videoKey, code }) }).catch(() => undefined);
    },
    [onError],
  );

  // 플레이어 만들기 (한 번)
  useEffect(() => {
    if (!clip.playable || !clip.youtubeId) return;
    let cancelled = false;
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;
        const el = document.createElement("div");
        hostRef.current.replaceChildren(el);
        playerRef.current = new YT.Player(el, {
          videoId: clip.youtubeId,
          width: "100%",
          height: "100%",
          playerVars: { start: Math.floor(clip.start), playsinline: 1, rel: 0, modestbranding: 1, origin: window.location.origin },
          events: {
            onReady: (e: any) => {
              if (cancelled) return;
              setReady(true);
              const avail: number[] = e.target.getAvailablePlaybackRates?.() ?? [1];
              setRates(SPEEDS.filter((s) => avail.includes(s)));
              e.target.seekTo(clipRef.current.start, true);
              // 장면·기술을 바꿔도 고른 속도를 이어 간다(느리게 여러 장면을 보는 용도)
              if (lastRate !== 1 && avail.includes(lastRate)) e.target.setPlaybackRate(lastRate);
              e.target.playVideo();
            },
            onStateChange: (e: any) => setPlaying(e.data === 1),
            onPlaybackRateChange: (e: any) => { lastRate = e.data; setRate(e.data); },
            onError: (e: any) => fail(classify(e.data), e.data),
          },
        });
      })
      .catch(() => !cancelled && fail("api", null));
    return () => {
      cancelled = true;
      try {
        playerRef.current?.destroy?.();
      } catch {}
      playerRef.current = null;
      setReady(false);
    };
    // 영상이 바뀔 때만 플레이어를 새로 만든다. 같은 영상 안 이동은 아래 효과가 맡는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip.youtubeId, clip.playable, attempt]);

  // 같은 영상 안에서 클립이 바뀌면 이동만 (빠름). 부모가 같은 값의 새 객체를 넘겨도 다시 움직이지 않게 값으로 비교한다
  const clipSig = `${clip.youtubeId}|${clip.start}|${clip.end}|${clip.moveStart}|${clip.playable}`;
  const prevSigRef = useRef(clipSig);
  useEffect(() => {
    const prev = clipRef.current;
    clipRef.current = clip;
    // 오류는 클립이 실제로 바뀔 때만 지운다. 유튜브는 오류 뒤에 onReady를 보내기도 해서 ready 변화로 지우면 안내가 사라진다
    if (prevSigRef.current !== clipSig) { setError(null); stopRef.current.fired = false; }
    prevSigRef.current = clipSig;
    const p = playerRef.current;
    if (!ready || !p) return;
    if (prev.youtubeId === clip.youtubeId) {
      p.seekTo(clip.start, true);
      p.playVideo();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipSig, ready]);

  // 구간 끝 처리와 진행 막대
  useEffect(() => {
    if (!ready) return;
    const id = window.setInterval(() => {
      const p = playerRef.current;
      if (!p?.getCurrentTime) return;
      const t = p.getCurrentTime();
      setNow(t);
      const c = clipRef.current;
      const st = stopRef.current;
      if (st.at !== undefined) {
        // 멈춘 뒤 영상을 직접 눌러 넘겨도 답하기 전에는 멈춤 지점 너머를 보이지 않는다
        if (t >= st.at - 0.05 && (!st.fired || t > st.at + 0.1)) {
          p.pauseVideo();
          p.seekTo(st.at, true);
          if (!st.fired) { st.fired = true; st.cb?.(); }
        }
        return;
      }
      if (t >= c.end) {
        if (loopRef.current) p.seekTo(c.start, true);
        else {
          p.pauseVideo();
          p.seekTo(c.end, true);
          onEndedRef.current?.();
        }
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [ready]);

  const p = () => playerRef.current;
  const toMoveStart = () => p()?.seekTo(Math.max(clip.start, clip.moveStart - 1), true);
  const toggle = () => (playing ? p()?.pauseVideo() : p()?.playVideo());
  const setSpeed = (s: number) => p()?.setPlaybackRate(s);

  // 재생할 수 없는 영상: 처음부터 원본 링크 (embeddable false, youtube_id 없음)
  const blockedFromData = !clip.playable;
  const shownError = blockedFromData ? { kind: (clip.youtubeId ? "blocked" : "unavailable") as PlaybackErrorKind, code: null } : error;

  // 키보드 조작: S는 1배 → 0.5배 → 0.25배 → 1배 (지원 속도만)
  const cycleSpeed = () => {
    const order = [1, 0.5, 0.25].filter((x) => rates.includes(x));
    const i = order.indexOf(rate);
    setSpeed(order[(i + 1) % order.length] ?? 1);
  };
  const playFrom = (sec: number) => {
    stopRef.current.fired = false;
    p()?.seekTo(Math.max(0, sec), true);
    p()?.playVideo();
  };
  if (handleRef) handleRef.current = { toggle, cycleSpeed, toggleLoop: () => setLoop((v) => !v), toMoveStart, playFrom };
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;
  useEffect(() => onStatusRef.current?.({ rate, loop, playing }), [rate, loop, playing]);
  useEffect(() => setLoop(loopProp), [loopProp]);

  const span = Math.max(0.001, clip.end - clip.start);
  const pct = (t: number) => `${Math.min(100, Math.max(0, ((t - clip.start) / span) * 100))}%`;

  return (
    <div className="clip-player">
      {title && <div className="cp-title">{title}</div>}
      <div className="cp-stage" aria-label="유튜브 플레이어">
        {shownError ? (
          <div key="unplay" className="cp-unplay" role="status">
            <p>{ERROR_TEXT[shownError.kind]}</p>
            {shownError.kind === "retry" || shownError.kind === "api" ? (
              <button className="btn" type="button" onClick={() => { setError(null); setAttempt((a) => a + 1); }}>
                다시 시도
              </button>
            ) : clip.sourceUrl ? (
              <a className="btn" href={clip.sourceUrl} target="_blank" rel="noopener noreferrer">
                유튜브에서 {fmtTime(clip.start).slice(0, 5)}부터 보기
              </a>
            ) : null}
          </div>
        ) : (
          <div key="host" ref={hostRef} className="cp-host" />
        )}
      </div>

      <div className="cp-progress" aria-hidden="true">
        <span className="cp-move" style={{ left: pct(clip.moveStart) }} title="기술 시작" />
        <span className="cp-now" style={{ width: pct(now) }} />
      </div>
      <div className="cp-times num sub">
        <span>구간 {fmtTime(clip.start)} ~ {fmtTime(clip.end)}</span>
        <span>기술 시작 {fmtTime(clip.moveStart)}</span>
      </div>

      <div className="cp-ctrl" hidden={hideControls}>
        <button className="btn pri cp-play" type="button" onClick={toggle} disabled={!ready || !!shownError}>
          {playing ? "멈춤" : "재생"}
        </button>
        <button className="btn" type="button" onClick={toMoveStart} disabled={!ready || !!shownError}>
          기술 시작으로
        </button>
        <button
          className={`btn${loop ? " on" : ""}`}
          type="button"
          aria-pressed={loop}
          onClick={() => setLoop((v) => !v)}
          disabled={!!shownError}
        >
          구간 반복
        </button>
        {/* 속도: 눌러 돌리는 한 단추 대신 세 칸을 늘 보이게(12/3 UX 평가) */}
        <span className="grp cp-speed" role="group" aria-label="재생 속도">
          {[1, 0.5, 0.25].map((x) => (
            <button
              key={x}
              className={`btn${rate === x ? " on" : ""}`}
              type="button"
              aria-pressed={rate === x}
              onClick={() => setSpeed(x)}
              disabled={!ready || !!shownError || !rates.includes(x)}
            >
              <span className="num">{x}배</span>
            </button>
          ))}
        </span>
        {extra && <span className="cp-extra">{extra}</span>}
      </div>
    </div>
  );
}

function fmtTime(sec: number) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${String(m).padStart(2, "0")}:${r.toFixed(1).padStart(4, "0")}`;
}
