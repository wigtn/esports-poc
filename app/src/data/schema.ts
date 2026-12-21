/**
 * 분석 데이터 JSON 8개의 형식 (형식 버전 1).
 * 업로드 검사와 화면 읽기가 이 정의 하나를 같이 쓴다 (PRD FR-020, §5.2).
 * 선수·캐릭터·기술·상황 이름은 여기에도 화면 코드에도 두지 않는다. 전부 데이터에서 온다.
 */
import { z } from "zod";

/** 키: 영문 소문자·숫자·_·- 만. 주소와 구분자에서 깨지지 않게 (참조 검사 7) */
export const Key = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9_-]*$/, "키는 영문 소문자, 숫자, _, - 만 씁니다");

const Sec = z.number().finite().min(0, "시각은 0 이상인 초 단위 숫자입니다");
const Count = z.number().int().min(0);
const Text = z.string().min(1);
/** 선택 필드: 없거나 null이면 null로 맞춘다. 화면은 null을 "준비 중"이나 "—"로 그린다 */
const opt = <T extends z.ZodType>(t: T) =>
  t.nullish().transform((v) => (v === undefined ? null : v));
/** 프레임 값은 문자열 그대로: "-13", "+27a", "-13~-11". 숫자로 와도 문자열로 바꾼다 */
const Frame = opt(z.union([z.string(), z.number()]).transform((v) => (typeof v === "number" ? (v > 0 ? `+${v}` : `${v}`) : v)));
const Interval = z.tuple([z.number().finite(), z.number().finite()]);

// ───────── meta.json
export const Bucket = z.object({ key: Key, label: Text });

export const Dimension = z.object({
  key: Key,
  name: Text,
  order: z.number().int(),
  /**
   * fixed: 모든 선수가 같은 구간(buckets)
   * per_player: 선수마다 구간이 다름(buckets_by_player). 예: 직전 자기 기술 "b+1 뒤"
   */
  bucket_source: z.enum(["fixed", "per_player"]),
  buckets: opt(z.array(Bucket)),
  buckets_by_player: opt(z.record(Key, z.array(Bucket))),
});

export const LiftSteps = z
  .object({
    /** 이 값 이상이면 많이 2단계 */
    hot2: z.number().positive(),
    /** 이 값 이상이면 많이 1단계 */
    hot1: z.number().positive(),
    /** 이 값 이하면 적게 1단계 */
    cold1: z.number().positive(),
    /** 이 값 이하면 적게 2단계 */
    cold2: z.number().positive(),
  })
  .refine((s) => s.hot2 > s.hot1 && s.hot1 > 1 && s.cold1 < 1 && s.cold2 < s.cold1, {
    message: "색 경계값은 hot2 > hot1 > 1 > cold1 > cold2 순서여야 합니다",
  });

export const Meta = z.object({
  schema_version: z.literal(1),
  data_version: Text,
  /** 분석 쪽이 만든 시각. 시간대가 있어야 한다 (예: 2026-11-20T14:02:00+09:00) */
  generated_at: z.iso.datetime({ offset: true }),
  is_sample: z.boolean(),
  /** 데이터 전체에 붙는 안내 한 줄. 예: "엔지니어 확인 전 · 리플레이 49경기에서 직접 계산한 값입니다" */
  notice: opt(Text),
  time_base: z.enum(["source", "youtube"]),
  self: z.object({ player_name: Text, character_key: Key, character_name: Text }),
  totals: opt(z.object({ videos: Count, matches: Count, rounds: Count })),
  features: z.record(Key, z.boolean()),
  dimensions: z.array(Dimension),
  display: z.object({
    lift_steps: LiftSteps,
    repeat_window_label: opt(Text),
  }),
});

// ───────── players.json
export const Player = z.object({
  player_key: Key,
  name: Text,
  /** 한 선수가 캐릭터 둘을 분석받으면 행을 둘로 나누고 같은 person_name을 넣는다 */
  person_name: opt(Text),
  character_key: Key,
  character_name: Text,
  order: z.number().int(),
  videos: Count,
  matches: Count,
  rounds: Count,
  /** 분석이 없는 선수의 사유. 예: "리플레이 9경기 · 데이터 부족". 화면은 "기술 분석 전" 자리에 이 문구를 보인다 */
  data_note: opt(Text),
});
export const PlayersFile = z.object({ players: z.array(Player) });

// ───────── videos.json
export const Video = z.object({
  video_key: Key,
  /** 정본. null이면 유튜브에 없는 영상: 클립은 "재생할 수 없음"으로 보인다 */
  youtube_id: opt(z.string().regex(/^[A-Za-z0-9_-]{11}$/, "유튜브 영상 ID는 11자입니다")),
  youtube_offset_sec: z.number().finite().default(0),
  embeddable: z.boolean().default(true),
  event_name: Text,
  match_label: opt(Text),
  game_version: opt(Text),
});
export const VideosFile = z.object({ videos: z.array(Video) });

// ───────── clips.json
export const Clip = z.object({
  clip_id: Key,
  video_key: Key,
  player_key: Key,
  move_key: Key,
  window_start_sec: Sec,
  window_end_sec: Sec,
  move_start_sec: Sec,
  reviewed: z.boolean().default(false),
  result: opt(z.enum(["block", "hit", "counter", "whiff"])),
  /** 사용 패턴용. 퀴즈 정답에는 쓰지 않는다 */
  next_move_key: opt(Key),
  /** 필터·표 연결용: {차원 키: 구간 키} */
  context: z.record(Key, Key).default({}),
  /** 화면에 보이는 실제 값: {차원 키: "남은 18초"} */
  context_detail: opt(z.record(Key, Text)),
  round_label: opt(Text),
});
export const ClipsFile = z.object({ clips: z.array(Clip) });

// ───────── moves.json
export const Move = z.object({
  player_key: Key,
  move_key: Key,
  /** 화면에 보이는 커맨드 표기 (df+2,3) */
  command: Text,
  name: opt(Text),
  is_main: z.boolean().default(false),
  hit_level: opt(Text),
  startup: Frame,
  on_block: Frame,
  on_hit: Frame,
  on_counter: Frame,
  frame_source: opt(Text),
  tags: z.array(Text).default([]),
  counter_summary: opt(Text),
  punish: opt(Text),
  evade: opt(Text),
  duck: opt(Text),
  counter_tip: opt(Text),
  counter_key: opt(Key),
  counter_label: opt(Text),
  demo: opt(z.object({ youtube_id: z.string().regex(/^[A-Za-z0-9_-]{11}$/), start_sec: Sec, end_sec: Sec })),
});
export const MovesFile = z.object({ moves: z.array(Move) });

// ───────── usage.json
export const Usage = z.object({
  player_key: Key,
  move_key: Key,
  per_round: z.number().finite().min(0),
  ci90: Interval,
  count: Count,
  low_sample: z.boolean().default(false),
});
export const UsageFile = z.object({ usage: z.array(Usage) });

// ───────── patterns.json
export const Pattern = z.object({
  player_key: Key,
  move_key: Key,
  /** 라운드 안 사용 시점 분포. 구간 수와 라벨은 데이터가 정한다 */
  timing_bins: z.array(z.object({ label: Text, share: z.number().min(0).max(1) })).default([]),
  repeat_rate: opt(z.number().min(0).max(1)),
  repeat_count: opt(Count),
  /** 다음 기술은 주축 10~15개 밖일 수 있어 키 참조가 아니라 커맨드 표기로 받는다 */
  next_moves: z.array(z.object({ command: Text, share: z.number().min(0).max(1) })).default([]),
  summary: opt(Text),
});
export const PatternsFile = z.object({ patterns: z.array(Pattern) });

// ───────── situational.json
export const SituationRow = z.object({
  player_key: Key,
  move_key: Key,
  dimension: Key,
  bucket: Key,
  per_min: opt(z.number().min(0)),
  lift: opt(z.number().min(0)),
  lift_ci: opt(Interval),
  /** 믿을 만한 차이인지. 판단은 분석 쪽이 한다 (원본 표시 방식 4) */
  highlight: z.boolean().default(false),
  n: Count,
  low_sample: z.boolean().default(false),
});
export const SituationSummary = z.object({
  player_key: Key,
  text: Text,
  move_key: opt(Key),
  dimension: opt(Key),
  bucket: opt(Key),
});
export const SituationalFile = z.object({
  rows: z.array(SituationRow),
  summary: z.array(SituationSummary).default([]),
});

// ───────── 묶음
export const FILES = {
  "meta.json": Meta,
  "players.json": PlayersFile,
  "videos.json": VideosFile,
  "clips.json": ClipsFile,
  "moves.json": MovesFile,
  "usage.json": UsageFile,
  "patterns.json": PatternsFile,
  "situational.json": SituationalFile,
} as const;

export type FileName = keyof typeof FILES;
export const FILE_NAMES = Object.keys(FILES) as FileName[];

export type Meta = z.output<typeof Meta>;
export type Dimension = z.output<typeof Dimension>;
export type Player = z.output<typeof Player>;
export type Video = z.output<typeof Video>;
export type Clip = z.output<typeof Clip>;
export type Move = z.output<typeof Move>;
export type Usage = z.output<typeof Usage>;
export type Pattern = z.output<typeof Pattern>;
export type SituationRow = z.output<typeof SituationRow>;

export type AnalysisData = {
  meta: Meta;
  players: Player[];
  videos: Video[];
  clips: Clip[];
  moves: Move[];
  usage: Usage[];
  patterns: Pattern[];
  situational: z.output<typeof SituationalFile>;
};

/** 각 파일에서 "항목 배열"이 있는 자리. 읽지 않은 필드 경고와 오류 위치 표시에 쓴다 */
export const ITEM_PATH: Record<FileName, { array: string | null; item: z.ZodObject }> = {
  "meta.json": { array: null, item: Meta },
  "players.json": { array: "players", item: Player },
  "videos.json": { array: "videos", item: Video },
  "clips.json": { array: "clips", item: Clip },
  "moves.json": { array: "moves", item: Move },
  "usage.json": { array: "usage", item: Usage },
  "patterns.json": { array: "patterns", item: Pattern },
  "situational.json": { array: "rows", item: SituationRow },
};
