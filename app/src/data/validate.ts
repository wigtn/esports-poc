/**
 * 업로드 검사 (FR-020, FR-021 2단계)
 * 1단계: 파일별 형식 검사 (schema.ts)
 * 2단계: 파일 간 참조 검사 9가지 (PRD §5.2)
 * 경고: 읽지 않은 필드, 선택 필드 채움 비율. 경고는 올리기를 막지 않는다.
 */
import { z } from "zod";
import { FILES, FILE_NAMES, ITEM_PATH, type AnalysisData, type FileName } from "./schema";

export type Issue = {
  level: "error" | "warning";
  file: FileName | "(묶음)";
  /** 사람이 읽는 위치. 예: "clips[12].window_end_sec" */
  where: string;
  message: string;
};

export type ValidationResult =
  | { ok: true; data: AnalysisData; issues: Issue[] }
  | { ok: false; data: null; issues: Issue[] };

const pathText = (base: string, path: PropertyKey[]) =>
  path.reduce<string>((acc, p) => (typeof p === "number" ? `${acc}[${p}]` : acc ? `${acc}.${String(p)}` : String(p)), base);

/** 1단계 + 경고 */
export function validateFiles(raw: Partial<Record<FileName, unknown>>): ValidationResult {
  const issues: Issue[] = [];
  const parsed: Partial<Record<FileName, unknown>> = {};

  for (const name of FILE_NAMES) {
    if (raw[name] === undefined) {
      issues.push({ level: "error", file: name, where: "", message: "파일이 없습니다. 8개를 한 묶음으로 올립니다" });
      continue;
    }
    const res = (FILES[name] as z.ZodType).safeParse(raw[name]);
    if (!res.success) {
      for (const iss of res.error.issues) {
        issues.push({ level: "error", file: name, where: pathText("", iss.path), message: iss.message });
      }
      continue;
    }
    parsed[name] = res.data;
    issues.push(...unknownFieldWarnings(name, raw[name]));
  }

  if (issues.some((i) => i.level === "error")) return { ok: false, data: null, issues };

  const data: AnalysisData = {
    meta: parsed["meta.json"] as AnalysisData["meta"],
    players: (parsed["players.json"] as { players: AnalysisData["players"] }).players,
    videos: (parsed["videos.json"] as { videos: AnalysisData["videos"] }).videos,
    clips: (parsed["clips.json"] as { clips: AnalysisData["clips"] }).clips,
    moves: (parsed["moves.json"] as { moves: AnalysisData["moves"] }).moves,
    usage: (parsed["usage.json"] as { usage: AnalysisData["usage"] }).usage,
    patterns: (parsed["patterns.json"] as { patterns: AnalysisData["patterns"] }).patterns,
    situational: parsed["situational.json"] as AnalysisData["situational"],
  };

  issues.push(...crossCheck(data), ...fillRateWarnings(data));
  const ok = !issues.some((i) => i.level === "error");
  return ok ? { ok, data, issues } : { ok, data: null, issues };
}

/** 모르는 필드는 버리되(strip) 무엇을 버렸는지 알린다. 필드 이름이 바뀌어 화면이 조용히 비는 것을 막는다 */
function unknownFieldWarnings(name: FileName, raw: unknown): Issue[] {
  const { array, item } = ITEM_PATH[name];
  const known = new Set(Object.keys(item.shape));
  const items: unknown[] = array ? ((raw as Record<string, unknown>)[array] as unknown[]) : [raw];
  const seen = new Map<string, number>();
  for (const it of items) {
    if (!it || typeof it !== "object") continue;
    for (const k of Object.keys(it)) if (!known.has(k)) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  return [...seen].map(([k, n]) => ({
    level: "warning" as const,
    file: name,
    where: array ? `${array}[].${k}` : k,
    message: `앱이 읽지 않는 필드입니다 (${n}곳). 이름이 바뀐 필드라면 형식 문서의 이름으로 맞춰 주세요`,
  }));
}

/** 선택 필드가 얼마나 채워졌는지. 0%면 경고 (대응·상황 값처럼 화면이 통째로 "준비 중"이 되는 필드) */
function fillRateWarnings(d: AnalysisData): Issue[] {
  const out: Issue[] = [];
  const rate = <T,>(rows: T[], pick: (r: T) => unknown) =>
    rows.length === 0 ? 1 : rows.filter((r) => pick(r) !== null && pick(r) !== undefined).length / rows.length;
  const check = <T,>(file: FileName, field: string, rows: T[], pick: (r: T) => unknown) => {
    const r = rate(rows, pick);
    if (r < 1) {
      out.push({
        level: "warning",
        file,
        where: field,
        message: `채움 ${Math.round(r * 100)}%. 빈 곳은 화면에 "준비 중" 또는 "—"로 보입니다`,
      });
    }
  };
  check("moves.json", "counter_summary", d.moves, (m) => m.counter_summary);
  check("moves.json", "counter_key", d.moves, (m) => m.counter_key);
  check("moves.json", "startup", d.moves, (m) => m.startup);
  check("clips.json", "context_detail", d.clips, (c) => c.context_detail);
  check("clips.json", "round_label", d.clips, (c) => c.round_label);
  return out;
}

/** 2단계: 파일 간 참조 검사 (PRD §5.2 1~9) */
export function crossCheck(d: AnalysisData): Issue[] {
  const out: Issue[] = [];
  const err = (file: Issue["file"], where: string, message: string) => out.push({ level: "error", file, where, message });
  const warn = (file: Issue["file"], where: string, message: string) => out.push({ level: "warning", file, where, message });

  const playerKeys = new Set(d.players.map((p) => p.player_key));
  const moveId = (p: string, m: string) => `${p}/${m}`;
  const moveKeys = new Set(d.moves.map((m) => moveId(m.player_key, m.move_key)));
  const videoKeys = new Set(d.videos.map((v) => v.video_key));
  const dims = new Map(d.meta.dimensions.map((x) => [x.key, x]));

  // 7. 키 중복
  const dup = <T,>(file: FileName, label: string, rows: T[], key: (r: T) => string) => {
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      const k = key(r);
      if (seen.has(k)) err(file, `${label}[${i}]`, `키가 겹칩니다: ${k}`);
      seen.add(k);
    });
  };
  dup("players.json", "players", d.players, (p) => p.player_key);
  dup("videos.json", "videos", d.videos, (v) => v.video_key);
  dup("clips.json", "clips", d.clips, (c) => c.clip_id);
  dup("moves.json", "moves", d.moves, (m) => moveId(m.player_key, m.move_key));
  dup("usage.json", "usage", d.usage, (u) => moveId(u.player_key, u.move_key));
  dup("patterns.json", "patterns", d.patterns, (u) => moveId(u.player_key, u.move_key));
  dup("situational.json", "rows", d.situational.rows, (r) => `${r.player_key}/${r.move_key}/${r.dimension}/${r.bucket}`);
  dup("meta.json", "dimensions", d.meta.dimensions, (x) => x.key);

  // 1. clips → videos, moves
  d.clips.forEach((c, i) => {
    if (!videoKeys.has(c.video_key)) err("clips.json", `clips[${i}].video_key`, `videos에 없는 영상입니다: ${c.video_key}`);
    if (!moveKeys.has(moveId(c.player_key, c.move_key)))
      err("clips.json", `clips[${i}].move_key`, `moves에 없는 기술입니다: ${c.player_key} ${c.move_key}`);
  });

  // 2. usage·patterns·situational → moves
  const toMoves = <T extends { player_key: string; move_key: string }>(file: FileName, label: string, rows: T[]) =>
    rows.forEach((r, i) => {
      if (!moveKeys.has(moveId(r.player_key, r.move_key)))
        err(file, `${label}[${i}].move_key`, `moves에 없는 기술입니다: ${r.player_key} ${r.move_key}`);
    });
  toMoves("usage.json", "usage", d.usage);
  toMoves("patterns.json", "patterns", d.patterns);
  toMoves("situational.json", "rows", d.situational.rows);

  // 3. features ↔ dimensions, 준비 중 차원에는 행이 없어야 함
  const featureKeys = Object.keys(d.meta.features);
  for (const k of featureKeys) if (!dims.has(k)) err("meta.json", `features.${k}`, `dimensions에 없는 차원입니다: ${k}`);
  for (const k of dims.keys()) if (!(k in d.meta.features)) err("meta.json", `dimensions.${k}`, `features에 제공 여부가 없습니다: ${k}`);
  d.situational.rows.forEach((r, i) => {
    if (!dims.has(r.dimension)) err("situational.json", `rows[${i}].dimension`, `meta.dimensions에 없는 차원입니다: ${r.dimension}`);
    else if (d.meta.features[r.dimension] !== true)
      err("situational.json", `rows[${i}].dimension`, `준비 중(features false) 차원에 행이 있습니다: ${r.dimension}. 제공하려면 features를 true로 바꿉니다`);
  });

  // 차원 구간 정의
  for (const dim of d.meta.dimensions) {
    if (dim.bucket_source === "fixed" && !dim.buckets?.length)
      err("meta.json", `dimensions.${dim.key}.buckets`, "fixed 차원에는 구간 목록이 있어야 합니다");
    if (dim.bucket_source === "per_player" && !dim.buckets_by_player)
      err("meta.json", `dimensions.${dim.key}.buckets_by_player`, "per_player 차원에는 선수별 구간 목록이 있어야 합니다");
    for (const pk of Object.keys(dim.buckets_by_player ?? {}))
      if (!playerKeys.has(pk)) err("meta.json", `dimensions.${dim.key}.buckets_by_player.${pk}`, `players에 없는 선수입니다: ${pk}`);
  }

  // 4. 구간 값이 그 차원의 구간 목록에 있음
  const bucketsOf = (dimKey: string, playerKey: string) => {
    const dim = dims.get(dimKey);
    if (!dim) return null;
    const list = dim.bucket_source === "fixed" ? dim.buckets : dim.buckets_by_player?.[playerKey];
    return new Set((list ?? []).map((b) => b.key));
  };
  d.situational.rows.forEach((r, i) => {
    const set = bucketsOf(r.dimension, r.player_key);
    if (set && !set.has(r.bucket)) err("situational.json", `rows[${i}].bucket`, `${r.dimension} 차원에 없는 구간입니다: ${r.bucket}`);
  });
  d.clips.forEach((c, i) => {
    for (const [dimKey, b] of Object.entries(c.context)) {
      const set = bucketsOf(dimKey, c.player_key);
      if (!set) err("clips.json", `clips[${i}].context.${dimKey}`, `meta.dimensions에 없는 차원입니다: ${dimKey}`);
      else if (!set.has(b)) err("clips.json", `clips[${i}].context.${dimKey}`, `${dimKey} 차원에 없는 구간입니다: ${b}`);
    }
  });
  d.situational.summary.forEach((s, i) => {
    if (!playerKeys.has(s.player_key)) err("situational.json", `summary[${i}].player_key`, `players에 없는 선수입니다: ${s.player_key}`);
  });

  // 5, 8. 시각 순서와 단위
  d.clips.forEach((c, i) => {
    if (!(c.window_start_sec <= c.move_start_sec && c.move_start_sec <= c.window_end_sec))
      err("clips.json", `clips[${i}]`, "window_start_sec ≤ move_start_sec ≤ window_end_sec 가 아닙니다");
    const len = c.window_end_sec - c.window_start_sec;
    if (len < 1 || len > 30) err("clips.json", `clips[${i}]`, `구간 길이가 ${len}초입니다. 1~30초여야 합니다(밀리초로 넣지 않았는지 확인)`);
  });

  // 6. moves → players, 선수마다 기술 1개 이상
  d.moves.forEach((m, i) => {
    if (!playerKeys.has(m.player_key)) err("moves.json", `moves[${i}].player_key`, `players에 없는 선수입니다: ${m.player_key}`);
  });
  for (const p of d.players) {
    if (!d.moves.some((m) => m.player_key === p.player_key))
      warn("moves.json", p.player_key, `${p.name} 선수의 기술이 0개입니다. 화면에는 "준비 중"으로 보입니다`);
  }

  // 9. time_base와 오프셋
  if (d.meta.time_base === "youtube") {
    const n = d.videos.filter((v) => v.youtube_offset_sec !== 0).length;
    if (n > 0) warn("videos.json", "youtube_offset_sec", `time_base가 youtube인데 오프셋이 0이 아닌 영상이 ${n}개입니다. 앱은 오프셋을 더하지 않습니다`);
  }

  return out;
}
