/**
 * 화면이 쓰는 값은 전부 여기서 활성 데이터로 만든다 (FR-018).
 * 선수·캐릭터·기술·상황 이름을 코드에 쓰지 않는다.
 */
import type { AnalysisData, Dimension, Move, Player, SituationRow, Usage } from "./schema";

const KST = "Asia/Seoul";

/** 공통 머리줄 (FR-013) */
export function selectDataStatus(d: AnalysisData) {
  const t = new Date(d.meta.generated_at);
  const parts = new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(t);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const pending = selectDimensions(d).filter((x) => !x.available);
  return {
    version: d.meta.data_version,
    // 화면 표시용: '0.3-real' 같은 영어 꼬리를 떼고 v를 붙인다(비교에는 version을 쓴다)
    versionText: `v${d.meta.data_version.replace(/^v/i, "").replace(/-[a-z]+$/i, "")}`,
    isSample: d.meta.is_sample,
    notice: d.meta.notice,
    generatedText: `${get("month")}/${get("day")} ${get("hour")}:${get("minute")}`,
    pendingCount: pending.length,
    pendingNames: pending.map((x) => x.name),
    availableNames: selectDimensions(d).filter((x) => x.available).map((x) => x.name),
  };
}

/** 데이터 순서대로 선수 (FR-001) */
export const selectPlayers = (d: AnalysisData): Player[] => [...d.players].sort((a, b) => a.order - b.order);

/** 차원: meta.dimensions 순서, 제공 여부 포함 */
export function selectDimensions(d: AnalysisData) {
  return [...d.meta.dimensions]
    .sort((a, b) => a.order - b.order)
    .map((dim) => ({ ...dim, available: d.meta.features[dim.key] === true }));
}

export function bucketsFor(dim: Dimension, playerKey: string) {
  return (dim.bucket_source === "fixed" ? dim.buckets : dim.buckets_by_player?.[playerKey]) ?? [];
}

export const moveOf = (d: AnalysisData, playerKey: string, moveKey: string): Move | undefined =>
  d.moves.find((m) => m.player_key === playerKey && m.move_key === moveKey);

/** 라운드당 사용이 많은 순. 파일 순서를 믿지 않는다 */
export const selectUsageRanked = (d: AnalysisData, playerKey: string): Usage[] =>
  d.usage.filter((u) => u.player_key === playerKey).sort((a, b) => b.per_round - a.per_round || b.count - a.count);

/** 색 단계 -2~2 (경계값은 meta.display.lift_steps) */
export function selectLiftStep(lift: number | null, s: AnalysisData["meta"]["display"]["lift_steps"]): -2 | -1 | 0 | 1 | 2 {
  if (lift === null) return 0;
  if (lift >= s.hot2) return 2;
  if (lift >= s.hot1) return 1;
  if (lift <= s.cold2) return -2;
  if (lift <= s.cold1) return -1;
  return 0;
}

/** 믿을 만한 상황 중 배수가 가장 큰 것. 준비 중 차원은 제외 */
export function selectTopSituations(d: AnalysisData, playerKey: string, moveKey?: string): SituationRow[] {
  return d.situational.rows
    .filter((r) => r.player_key === playerKey && (!moveKey || r.move_key === moveKey))
    .filter((r) => r.highlight && r.lift !== null && d.meta.features[r.dimension] === true)
    .sort((a, b) => (b.lift ?? 0) - (a.lift ?? 0) || b.n - a.n);
}

/** 배수 크기: 2배와 0.5배를 같은 크기로 본다. 0배(전혀 안 씀)는 가장 큰 감소로 */
const liftSize = (lift: number) => (lift > 0 ? Math.abs(Math.log(lift)) : Number.MAX_VALUE);

type LiftRow = SituationRow & { lift: number };

export type SituationCard = {
  row: LiftRow;
  move: Move | undefined;
  command: string;
  dimName: string;
  bucketLabel: string;
  /** 평소(전체) 분당 사용. 이 상황의 per_min을 배수로 나눠 구한다. 값이 없거나 0배면 null */
  basePerMin: number | null;
};

/**
 * 상황별 분석 카드(03 화면). 제공 중인 차원만 쓴다.
 * - more / less: 믿을 만한 차이(highlight)만, 배수가 큰 순(2배와 0.5배를 같은 크기로). 0배는 less
 * - 배수 값이 없는 칸(null)은 어디에도 넣지 않는다
 * - unsure: 색 단계에는 들지만 확실하지 않은 칸(표본 적음 제외), 배수가 큰 순
 */
export function selectSituationCards(d: AnalysisData, playerKey: string, unsureLimit = 8) {
  const steps = d.meta.display.lift_steps;
  const toCard = (r: LiftRow): SituationCard => {
    const move = moveOf(d, playerKey, r.move_key);
    const { dimName, bucketLabel: bl } = bucketLabel(d, r.dimension, r.bucket, playerKey);
    return {
      row: r,
      move,
      command: move?.command ?? r.move_key,
      dimName,
      bucketLabel: bl,
      basePerMin: r.per_min != null && r.lift > 0 ? r.per_min / r.lift : null,
    };
  };
  const rows = d.situational.rows.filter(
    (r): r is LiftRow => r.player_key === playerKey && r.lift != null && d.meta.features[r.dimension] === true,
  );
  const bySize = (a: LiftRow, b: LiftRow) => liftSize(b.lift) - liftSize(a.lift) || b.n - a.n;
  const sure = rows.filter((r) => r.highlight);
  return {
    more: sure.filter((r) => r.lift > 1).sort(bySize).map(toCard),
    less: sure.filter((r) => r.lift < 1).sort(bySize).map(toCard),
    unsure: rows
      .filter((r) => !r.highlight && !r.low_sample && selectLiftStep(r.lift, steps) !== 0)
      .sort(bySize)
      .slice(0, unsureLimit)
      .map(toCard),
  };
}

export function bucketLabel(d: AnalysisData, dimKey: string, bucketKey: string, playerKey: string) {
  const dim = d.meta.dimensions.find((x) => x.key === dimKey);
  const b = dim ? bucketsFor(dim, playerKey).find((x) => x.key === bucketKey) : undefined;
  return { dimName: dim?.name ?? dimKey, bucketLabel: b?.label ?? bucketKey };
}

/** 홈 요약표 (FR-014, 03 홈) */
export function selectHomeSummary(d: AnalysisData) {
  return {
    totals: d.meta.totals,
    rows: selectPlayers(d).map((p) => {
      const ranked = selectUsageRanked(d, p.player_key);
      const top3 = ranked.slice(0, 3).map((u) => ({
        moveKey: u.move_key,
        command: moveOf(d, p.player_key, u.move_key)?.command ?? u.move_key,
        // 기술마다 대응을 같은 줄에 (12/3 평가: 1위 기술 하나에만 대응이 있으면 브리핑이 안 끝난다)
        counter: (() => { const m = moveOf(d, p.player_key, u.move_key); return m ? m.counter_summary ?? m.counter_label ?? null : null; })(),
        hitLevel: moveOf(d, p.player_key, u.move_key)?.hit_level ?? null,
        onBlock: moveOf(d, p.player_key, u.move_key)?.on_block ?? null,
        perRound: u.per_round,
        count: u.count,
        lowSample: u.low_sample,
      }));
      // 홈의 "더 자주 쓰는 상황"은 평소보다 늘어난 행(lift > 1)만 고른다
      const topRow = selectTopSituations(d, p.player_key).find((r) => (r.lift ?? 0) > 1);
      const topSituation = topRow
        ? (() => {
            const { dimName, bucketLabel: bl } = bucketLabel(d, topRow.dimension, topRow.bucket, p.player_key);
            return {
              moveKey: topRow.move_key,
              dimension: topRow.dimension,
              bucket: topRow.bucket,
              command: moveOf(d, p.player_key, topRow.move_key)?.command ?? topRow.move_key,
              dimName,
              bucketLabel: bl,
              lift: topRow.lift as number,
              n: topRow.n,
            };
          })()
        : null;
      // 대응: 주력 기술 중 사용 1위의 대응 (없으면 null → "대응은 아직 정리 안 됨")
      const mainFirst =
        ranked.map((u) => moveOf(d, p.player_key, u.move_key)).find((m) => m?.is_main) ??
        moveOf(d, p.player_key, ranked[0]?.move_key ?? "");
      const counterText = mainFirst ? mainFirst.counter_summary ?? mainFirst.counter_label : null;
      return {
        player: p,
        top3,
        evidence: top3.reduce((a, t) => a + t.count, 0),
        topSituation,
        // 상황 데이터는 있는데 믿을 만한 차이만 없는 경우("준비 중"과 구분)
        hasSituational: d.situational.rows.some((r) => r.player_key === p.player_key),
        counter: mainFirst && counterText ? { command: mainFirst.command, text: counterText } : null,
      };
    }),
  };
}

/**
 * 재생 시각 (FR-022). time_base가 source면 영상별 youtube_offset_sec를 세 값에 모두 더한다.
 */
export function clipPlayback(d: AnalysisData, clip: AnalysisData["clips"][number]) {
  const video = d.videos.find((v) => v.video_key === clip.video_key);
  const off = d.meta.time_base === "source" ? video?.youtube_offset_sec ?? 0 : 0;
  const start = Math.max(0, clip.window_start_sec + off);
  const end = clip.window_end_sec + off;
  const moveStart = clip.move_start_sec + off;
  const youtubeId = video?.youtube_id ?? null;
  return {
    youtubeId,
    playable: !!youtubeId && video?.embeddable !== false,
    start,
    end,
    moveStart,
    /** 재생할 수 없을 때 보여 줄 원본 링크 (해당 시각) */
    sourceUrl: youtubeId ? `https://www.youtube.com/watch?v=${youtubeId}&t=${Math.floor(start)}s` : null,
    eventName: video?.event_name ?? "",
    /** 재생 오류 기록용 (FR-023) */
    clipId: clip.clip_id,
    videoKey: clip.video_key,
    /** 시각 차이: 분석 영상 기준 시각 → 유튜브 시각 */
    offset: off,
  };
}

/** 기술별 분석 화면(/players/[선수]?move=)이 그 기술을 열 수 있는지. 사용 순위에 있는 기술만 연다 */
export const hasMoveDetail = (d: AnalysisData, playerKey: string, moveKey: string) =>
  d.usage.some((u) => u.player_key === playerKey && u.move_key === moveKey);

/** 순위 목록 줄 (FR-002) */
export function selectMoveRank(d: AnalysisData, playerKey: string) {
  return selectUsageRanked(d, playerKey).map((u, i) => {
    const m = moveOf(d, playerKey, u.move_key);
    return { rank: i + 1, usage: u, move: m, command: m?.command ?? u.move_key };
  });
}

export type ClipFilter = { reviewedOnly: boolean; dims: Record<string, string>; videoEvent: string };
export const emptyFilter: ClipFilter = { reviewedOnly: false, dims: {}, videoEvent: "" };

/** 그 기술의 클립: 검수 우선, 그다음 시각 순 (FR-010) */
export function selectClips(d: AnalysisData, playerKey: string, moveKey: string, f: ClipFilter = emptyFilter) {
  const eventOf = new Map(d.videos.map((v) => [v.video_key, v.event_name]));
  return d.clips
    .filter((c) => c.player_key === playerKey && c.move_key === moveKey)
    .filter((c) => !f.reviewedOnly || c.reviewed)
    .filter((c) => !f.videoEvent || eventOf.get(c.video_key) === f.videoEvent)
    .filter((c) => Object.entries(f.dims).every(([k, b]) => !b || c.context[k] === b))
    .sort((a, b) => Number(b.reviewed) - Number(a.reviewed) || a.video_key.localeCompare(b.video_key) || a.move_start_sec - b.move_start_sec);
}

/** 클립의 상황 값: 제공 중인 차원마다 실제 값(context_detail), 없으면 구간 이름 */
export function selectClipContext(d: AnalysisData, clip: AnalysisData["clips"][number]) {
  return selectDimensions(d)
    .filter((x) => x.available)
    .map((dim) => {
      const b = clip.context[dim.key];
      const label = clip.context_detail?.[dim.key] ?? (b ? bucketsFor(dim, clip.player_key).find((x) => x.key === b)?.label : undefined);
      return { key: dim.key, name: dim.name, value: label ?? "—" };
    });
}

/** 같은 캐릭터의 다른 선수 (FR-006). 표시 이름이 아니라 character_key로 맞춘다 */
export function selectComparePeers(d: AnalysisData, playerKey: string) {
  const me = d.players.find((p) => p.player_key === playerKey);
  if (!me) return [];
  return selectPlayers(d).filter((p) => p.player_key !== playerKey && p.character_key === me.character_key);
}

export const usageOf = (d: AnalysisData, playerKey: string, moveKey: string) =>
  d.usage.find((u) => u.player_key === playerKey && u.move_key === moveKey);

export const patternOf = (d: AnalysisData, playerKey: string, moveKey: string) =>
  d.patterns.find((u) => u.player_key === playerKey && u.move_key === moveKey);

export const RESULT_LABEL: Record<string, string> = { block: "막힘", hit: "히트", counter: "카운터", whiff: "헛침" };

export function fmtClock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
