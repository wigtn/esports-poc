// 샘플 데이터 8개를 만든다 (FR-020, is_sample: true).
// 숫자는 와이어프레임 다듬은판(홈 요약표, 무릎 상황 표)을 따른다. 명단은 게임단 요청 그대로.
// 실행: node scripts/make-sample.mjs  → fixtures/sample/*.json
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// SAMPLE_OUT으로 다른 폴더에 만들 수 있다(진짜 영상 ID 시험본 등). 기본은 fixtures/sample
const OUT = process.env.SAMPLE_OUT ?? join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "sample");
mkdirSync(OUT, { recursive: true });

// 같은 입력이면 같은 결과가 나오게 하는 난수
let seed = 20261127;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const r2 = (x) => Math.round(x * 100) / 100;
const r1 = (x) => Math.round(x * 10) / 10;

// 커맨드 → 키 (키는 영문 소문자·숫자·_ 만)
const keyOf = (cmd) =>
  cmd.toLowerCase().replace(/\+/g, "").replace(/,/g, "_").replace(/[^a-z0-9_]/g, "") || "move";

// ───── 명단 (게임단 요청: 바꾸지 않는다)
const players = [
  { player_key: "knee", name: "무릎", character_key: "bryan", character_name: "브라이언", order: 1, videos: 5, matches: 9, rounds: 77 },
  { player_key: "lowhigh", name: "로하이", character_key: "bryan", character_name: "브라이언", order: 2, videos: 4, matches: 7, rounds: 64 },
  { player_key: "mulgold", name: "물골드", character_key: "fahkumram", character_name: "파쿠람", order: 3, videos: 4, matches: 6, rounds: 58 },
  { player_key: "rangchu", name: "랑추", character_key: "fahkumram", character_name: "파쿠람", order: 4, videos: 3, matches: 5, rounds: 41 },
  { player_key: "arslan_ash", name: "ARSLAN ASH", character_key: "zafina", character_name: "자피나", order: 5, videos: 2, matches: 4, rounds: 36 },
];

// ───── 기술: [커맨드, 라운드당, 근거 횟수, 표본 적음, 주력]
const moveSets = {
  knee: [["f+3", 1.84, 142, false, true], ["df+2,3", 1.32, 102, false, true], ["b+1", 1.05, 81, false, true], ["df+3", 0.92, 71, false, false], ["d+4", 0.61, 47, false, false], ["3+4", 0.14, 11, true, false]],
  lowhigh: [["b+1", 1.51, 97, false, true], ["f+4", 1.22, 78, false, true], ["d+4", 0.98, 63, false, true], ["df+2,3", 0.71, 45, false, false], ["f+3", 0.55, 35, false, false], ["3+4", 0.17, 11, true, false]],
  mulgold: [["b+4", 1.62, 94, false, true], ["d+3", 1.4, 81, false, true], ["df+3", 0.87, 50, false, true], ["df+2", 0.66, 38, false, false], ["f+2,1", 0.43, 25, false, false], ["b+3", 0.19, 11, true, false]],
  rangchu: [["d+3", 1.2, 49, false, true], ["df+2", 1.02, 42, false, true], ["b+4", 0.8, 33, false, true], ["df+3", 0.62, 25, false, false], ["f+2,1", 0.39, 16, false, false]],
  arslan_ash: [["df+1", 1.44, 52, false, true], ["b+1", 1.11, 40, false, true], ["3+4", 0.22, 8, true, false], ["d+3", 0.83, 30, false, true], ["f+4", 0.5, 18, false, false]],
};

// 대응: [요약, 확정반격, 피할 방향, 앉아 피하기, 퀴즈 키, 퀴즈 문장, 팁]
const counters = [
  ["막고 왼쪽 횡", "확정반격 없음 (막혀도 +1)", "왼쪽 횡", "해당 없음", "block_step_left", "막고 왼쪽 횡", "연습 모드 녹화로 10번 중 8번 막기"],
  ["막고 바로 d+1", "d+1 (가드 -10)", "오른쪽 횡", "해당 없음", "block_d1", "막고 바로 d+1", null],
  ["앉아서 피하기", null, null, "가능 (상단)", "duck", "앉아서 피하기", "2타째가 상단이라 앉으면 뜸"],
  ["2타 막고 반격", "1,2 (가드 -12)", "오른쪽 횡", "해당 없음", "block_second_punish", "2타 막고 반격", null],
  ["막고 잽", "1 (가드 -10)", null, "해당 없음", "block_jab", "막고 잽", null],
  ["뒤로 빠지기", null, "뒤로", "해당 없음", "backdash", "뒤로 빠지기", null],
];

// 기술 이름: 엔지니어 리플레이 자료(브라이언 기술표)에 있는 것만. 없는 기술은 이름을 비워 둔다
const moveNames = {
  bryan: { "f+3": "Knee Strike", "b+1": "Chopping Elbow", "d+4": "Low Kick", "3+4": "Middle Side Kick" },
};

const moves = [];
const usage = [];
const patterns = [];
for (const p of players) {
  moveSets[p.player_key].forEach(([cmd, pr, n, low, main], i) => {
    const move_key = keyOf(cmd);
    const c = counters[(i + p.order) % counters.length];
    const hasCounter = !(p.player_key === "rangchu" && i === 4); // 일부러 하나는 대응 미정
    // 홈 표의 대응 칸이 와이어프레임과 같게 첫 기술 대응을 고정
    const firstCounter = { knee: 0, lowhigh: 1, mulgold: 2, rangchu: 3, arslan_ash: 4 }[p.player_key];
    const cc = i === 0 ? counters[firstCounter] : c;
    moves.push({
      player_key: p.player_key,
      move_key,
      command: cmd,
      ...(moveNames[p.character_key]?.[cmd] ? { name: moveNames[p.character_key][cmd] } : {}),
      is_main: main,
      hit_level: pick(["중단", "하단", "상단", "중단, 중단"]),
      startup: `i${12 + Math.floor(rnd() * 10)}`,
      on_block: pick(["-13", "+1", "-6", "-10", "-13~-11", "-4"]),
      on_hit: pick(["+5", "+27a", "+3", "+8"]),
      on_counter: pick(["+27a", "+8", "뜸", "+5"]),
      frame_source: "샘플 값",
      tags: rnd() > 0.5 ? ["카운터 시 띄움"] : ["막혀도 유리"],
      ...(hasCounter
        ? { counter_summary: cc[0], punish: cc[1], evade: cc[2], duck: cc[3], counter_key: cc[4], counter_label: cc[5], counter_tip: cc[6] }
        : {}),
    });
    usage.push({
      player_key: p.player_key,
      move_key,
      per_round: pr,
      ci90: [r2(pr * 0.82), r2(pr * 1.18)],
      count: n,
      low_sample: low,
    });
    const bins = Array.from({ length: 6 }, () => 0.05 + rnd());
    const sum = bins.reduce((a, b) => a + b, 0);
    const repeat = r2(0.1 + rnd() * 0.3);
    patterns.push({
      player_key: p.player_key,
      move_key,
      timing_bins: ["0~10초", "10~20초", "20~30초", "30~40초", "40~50초", "50초~"].map((label, k) => ({ label, share: r2(bins[k] / sum) })),
      repeat_rate: repeat,
      repeat_count: Math.round(n * repeat),
      next_moves: [
        { command: "1,2", share: 0.27 },
        { command: "df+1", share: 0.18 },
      ],
      summary: null,
    });
  });
}

// ───── 상황 차원 (원본 기획서 상황 표)
const fixed = (pairs) => pairs.map(([key, label]) => ({ key, label }));
const dimensions = [
  { key: "timer", name: "남은 시간", order: 1, bucket_source: "fixed", buckets: fixed([["le10", "10초 이하"], ["s11_30", "11~30초"], ["s31_60", "31~60초"]]) },
  { key: "hp_diff", name: "체력 차이", order: 2, bucket_source: "fixed", buckets: fixed([["behind", "열세"], ["even", "비슷"], ["ahead", "우세"]]) },
  { key: "round_score", name: "라운드 스코어", order: 3, bucket_source: "fixed", buckets: fixed([["match_point", "매치 포인트"], ["losing", "지는 중"], ["winning", "이기는 중"]]) },
  { key: "round_phase", name: "라운드 안 시점", order: 4, bucket_source: "fixed", buckets: fixed([["start10", "시작 10초"], ["mid", "중반"], ["late", "후반"]]) },
  {
    key: "prev_self_move",
    name: "직전 자기 기술",
    order: 5,
    bucket_source: "per_player",
    buckets_by_player: Object.fromEntries(
      players.map((p) => {
        const [a, b] = moveSets[p.player_key];
        return [p.player_key, [{ key: `after_${keyOf(a[0])}`, label: `${a[0]} 뒤` }, { key: "after_1_2", label: "1,2 뒤" }]];
      }),
    ),
  },
  { key: "distance", name: "거리", order: 6, bucket_source: "fixed", buckets: fixed([["close", "붙어 있음"], ["mid", "중거리"], ["far", "원거리"]]) },
  { key: "wall", name: "벽", order: 7, bucket_source: "fixed", buckets: fixed([["near", "벽 가까이"], ["center", "중앙"]]) },
  { key: "prev_opponent_action", name: "상대 행동", order: 8, bucket_source: "fixed", buckets: fixed([["after_blocked", "막힌 뒤"], ["after_hit", "맞은 뒤"]]) },
];
const features = { timer: true, hp_diff: true, round_score: true, round_phase: true, prev_self_move: true, distance: false, wall: false, prev_opponent_action: false };

// 무릎 상황 표: 와이어프레임 그대로. 값: [lift, 표시] 표시 h=믿을 만함, l=표본 적음, n=값 없음
const kneeGrid = {
  f3: "1.1 0.9 1.0 | 1.3 1.0 0.6h | 1.1 1.9l 0.9 | 1.0 1.1 0.9 | 1.7h 1.0",
  df2_3: "2.4h 1.0 0.7 | 1.4 0.9 0.8 | 2.2h 1.1 0.9 | 0.6 1.0 1.3 | 1.1 2.6l",
  df3: "1.0 1.1 0.9 | 2.1h 0.9 0.4h | 1.6l 1.0 1.0 | 0.9 1.0 1.1 | 0.8 1.2",
  b1: "0.9 1.0 1.3 | 1.0 1.1 0.9 | 0.7 1.0 1.1 | 1.8h 0.9 0.6 | n 1.4",
  d4: "1.6 1.0 0.8 | 1.1 1.0 0.9 | 0.5l 1.2 1.0 | 1.0 1.1 0.9 | 2.0l 0.9",
  "34": "nl 0.8l 1.2l | 1.5l 0.9l 0.7l | nl 1.3l 0.9l | 0.8l 1.1l 1.0l | nl nl",
};
// 다른 선수의 "더 자주 쓰는 때" (홈 표와 같게)
const featured = {
  lowhigh: { move: "d4", dim: "timer", bucket: "le10", lift: 1.8, n: 22 },
  mulgold: { move: "df3", dim: "round_score", bucket: "match_point", lift: 1.9, n: 18 },
  arslan_ash: { move: "d3", dim: "hp_diff", bucket: "ahead", lift: 1.6, n: 14 },
};
const activeDims = dimensions.filter((d) => features[d.key]);
const bucketsFor = (d, pk) => (d.bucket_source === "fixed" ? d.buckets : d.buckets_by_player[pk]);

const rows = [];
for (const p of players) {
  const pm = moves.filter((m) => m.player_key === p.player_key);
  for (const m of pm) {
    const cells = p.player_key === "knee" ? kneeGrid[m.move_key].split("|").flatMap((g) => g.trim().split(/\s+/)) : null;
    let ci = 0;
    for (const d of activeDims) {
      for (const b of bucketsFor(d, p.player_key)) {
        const tok = cells ? cells[ci++] : null;
        let lift, highlight = false, low = false;
        if (tok) {
          low = tok.includes("l");
          highlight = tok.includes("h");
          lift = tok.startsWith("n") ? null : parseFloat(tok);
        } else {
          lift = r1(0.7 + rnd() * 0.6);
          const f = featured[p.player_key];
          if (f && f.move === m.move_key && f.dim === d.key && f.bucket === b.key) {
            lift = f.lift;
            highlight = true;
          }
          low = usage.find((u) => u.player_key === p.player_key && u.move_key === m.move_key).low_sample;
          // 랑추는 믿을 만한 차이가 없다 (홈 "더 자주 쓰는 때"가 "준비 중"으로 보이게)
        }
        const n = lift === null ? 0 : Math.max(1, Math.round((tok ? 30 : 15) * (lift ?? 1) * (low ? 0.2 : 1)));
        const f = featured[p.player_key];
        rows.push({
          player_key: p.player_key,
          move_key: m.move_key,
          dimension: d.key,
          bucket: b.key,
          per_min: lift === null ? null : r2(lift * 0.9),
          lift,
          lift_ci: lift === null ? null : highlight ? [r1(lift * 0.76), r1(lift * 1.29)] : [r1(Math.min(lift, 1) * 0.7), r1(Math.max(lift, 1) * 1.3)],
          highlight,
          n: f && f.move === m.move_key && f.dim === d.key && f.bucket === b.key ? f.n : p.player_key === "knee" && m.move_key === "df3" && b.key === "behind" ? 31 : n,
          low_sample: low,
        });
      }
    }
  }
}
const summary = [
  { player_key: "knee", text: "체력 30%p 이상 열세일 때 df+3을 평소의 2.1배", move_key: "df3", dimension: "hp_diff", bucket: "behind" },
  { player_key: "knee", text: "남은 시간 10초 이하에서 df+2,3을 평소의 2.4배", move_key: "df2_3", dimension: "timer", bucket: "le10" },
  { player_key: "knee", text: "라운드 시작 10초 안에 b+1을 평소의 1.8배", move_key: "b1", dimension: "round_phase", bucket: "start10" },
];

// ───── 영상과 클립 (유튜브 ID는 샘플 자리. Phase 2에서 실제 대회 영상으로 바꾼다)
const events = ["2025 대회 A 결승", "2025 대회 B 8강", "2026 대회 C 4강", "2026 대회 D 예선"];
// REAL_VIDEOS=1 이면 find-videos.mjs가 찾은 후보(out/video-candidates.json) 중 앱 안 재생이 되는 긴 영상 ID를 넣는다.
// 재생·퀴즈 멈춤·함께 보기를 진짜 영상으로 시험하기 위한 것이다. 클립 시각은 여전히 지어낸 값이라 장면 내용은 맞지 않는다.
let realIds = [];
if (process.env.REAL_VIDEOS === "1") {
  const { readFileSync, existsSync } = await import("node:fs");
  const f = new URL("../out/video-candidates.json", import.meta.url);
  if (existsSync(f)) realIds = JSON.parse(readFileSync(f, "utf8")).filter((v) => v.embeddable && v.privacy === "public" && v.duration_min >= 25).map((v) => v.youtube_id);
}
const videos = [];
for (let i = 1; i <= 18; i++) {
  videos.push({
    video_key: `v${String(i).padStart(2, "0")}`,
    youtube_id: realIds[i - 1] ?? `SAMPLEvid${String(i).padStart(2, "0")}`,
    youtube_offset_sec: i % 3 === 0 ? 2.5 : 0,
    embeddable: i !== 7,
    event_name: events[i % events.length],
    match_label: null,
    game_version: "2.05",
  });
}
const hpText = { behind: (x) => `체력 ${x}%p 열세`, even: () => "체력 비슷", ahead: (x) => `체력 ${x}%p 우세` };
const clips = [];
let cid = 1;
for (const u of usage) {
  const count = Math.min(14, Math.max(3, Math.round(u.count / 10)));
  const pk = u.player_key;
  for (let k = 0; k < count; k++) {
    const ms = r1(30 + rnd() * 1500);
    const ctx = {};
    const det = {};
    for (const d of activeDims) {
      const b = pick(bucketsFor(d, pk));
      ctx[d.key] = b.key;
      if (d.key === "timer") det.timer = `남은 ${b.key === "le10" ? 3 + Math.floor(rnd() * 7) : b.key === "s11_30" ? 11 + Math.floor(rnd() * 19) : 31 + Math.floor(rnd() * 29)}초`;
      if (d.key === "hp_diff") det.hp_diff = hpText[b.key](30 + Math.floor(rnd() * 20));
      if (d.key === "round_score") det.round_score = b.key === "match_point" ? "2 : 2" : b.key === "losing" ? "0 : 1" : "1 : 0";
    }
    clips.push({
      clip_id: `c${String(cid++).padStart(4, "0")}`,
      video_key: pick(videos).video_key,
      player_key: pk,
      move_key: u.move_key,
      window_start_sec: r1(ms - 3),
      window_end_sec: r1(ms + 4),
      move_start_sec: ms,
      reviewed: rnd() > 0.4,
      result: pick(["block", "hit", "counter"]),
      next_move_key: null,
      context: ctx,
      context_detail: det,
      round_label: `${1 + Math.floor(rnd() * 3)}라운드`,
    });
  }
}

const meta = {
  schema_version: 1,
  data_version: "v0.3",
  generated_at: "2026-11-20T14:02:00+09:00",
  is_sample: true,
  time_base: "source",
  self: { player_name: "ULSAN", character_key: "dragunov", character_name: "드라구노프" },
  totals: { videos: 18, matches: 31, rounds: 276 },
  features,
  dimensions,
  display: { lift_steps: { hot2: 1.5, hot1: 1.2, cold1: 0.8, cold2: 0.5 }, repeat_window_label: "5초" },
};

const files = {
  "meta.json": meta,
  "players.json": { players },
  "videos.json": { videos },
  "clips.json": { clips },
  "moves.json": { moves },
  "usage.json": { usage },
  "patterns.json": { patterns },
  "situational.json": { rows, summary },
};
for (const [name, body] of Object.entries(files)) writeFileSync(join(OUT, name), JSON.stringify(body, null, 2) + "\n");
console.log(`샘플 8개: 선수 ${players.length}, 기술 ${moves.length}, 클립 ${clips.length}, 상황 행 ${rows.length}`);
