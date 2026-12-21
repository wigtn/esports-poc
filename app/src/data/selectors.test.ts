import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FILE_NAMES } from "./schema";
import { validateFiles } from "./validate";
import { clipPlayback, selectDataStatus, selectHomeSummary, hasMoveDetail, selectLiftStep, selectSituationCards } from "./selectors";

const DIR = join(import.meta.dirname, "..", "..", "fixtures", "sample");
const raw = () => Object.fromEntries(FILE_NAMES.map((n) => [n, JSON.parse(readFileSync(join(DIR, n), "utf8"))])) as any;
const data = (r = raw()) => {
  const v = validateFiles(r);
  if (!v.ok) throw new Error("샘플 검사 실패");
  return v.data;
};

describe("재생 시각 (FR-022)", () => {
  it("source 기준이면 오프셋을 세 시각에 더한다", () => {
    const d = data();
    const clip = d.clips.find((c) => d.videos.find((v) => v.video_key === c.video_key)!.youtube_offset_sec !== 0)!;
    const p = clipPlayback(d, clip);
    expect(p.start).toBeCloseTo(clip.window_start_sec + 2.5);
    expect(p.moveStart).toBeCloseTo(clip.move_start_sec + 2.5);
    expect(p.end).toBeCloseTo(clip.window_end_sec + 2.5);
  });
  it("youtube 기준이면 더하지 않는다", () => {
    const r = raw();
    r["meta.json"].time_base = "youtube";
    const d = data(r);
    const clip = d.clips[0];
    expect(clipPlayback(d, clip).start).toBe(clip.window_start_sec);
  });
  it("외부 재생이 막힌 영상은 처음부터 원본 링크", () => {
    const d = data();
    const clip = d.clips.find((c) => c.video_key === "v07");
    if (!clip) return;
    const p = clipPlayback(d, clip);
    expect(p.playable).toBe(false);
    expect(p.sourceUrl).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=.+&t=\d+s$/);
  });
});

describe("홈 요약", () => {
  it("화면 값이 데이터에서만 온다: 선수 이름을 바꾸면 그대로 바뀐다", () => {
    const r = raw();
    r["players.json"].players[0].name = "바뀐이름";
    expect(selectHomeSummary(data(r)).rows[0].player.name).toBe("바뀐이름");
  });
  it("준비 중 차원은 '더 자주 쓰는 때'에 나오지 않는다", () => {
    const d = data();
    for (const row of selectHomeSummary(d).rows) {
      if (row.topSituation) expect(["거리", "벽", "상대 행동"]).not.toContain(row.topSituation.dimName);
    }
  });
  it("대응이 전혀 없으면 null", () => {
    const r = raw();
    for (const m of r["moves.json"].moves) for (const k of ["counter_summary", "counter_label"]) delete m[k];
    expect(selectHomeSummary(data(r)).rows.every((x) => x.counter === null)).toBe(true);
  });
});

describe("색 단계", () => {
  const s = { hot2: 1.5, hot1: 1.2, cold1: 0.8, cold2: 0.5 };
  it("경계값을 데이터에서 읽는다", () => {
    expect([2.1, 1.3, 1.0, 0.7, 0.4].map((x) => selectLiftStep(x, s))).toEqual([2, 1, 0, -1, -2]);
    expect(selectLiftStep(1.3, { ...s, hot2: 1.25 })).toBe(2);
  });
});

describe("상황 카드", () => {
  it("더 자주/덜은 믿을 만한 차이만, 배수가 큰 순(0.5배와 2배를 같은 크기로)", () => {
    const d = data();
    const { more, less } = selectSituationCards(d, "knee");
    expect(more.length).toBeGreaterThan(0);
    for (const c of [...more, ...less]) expect(c.row.highlight).toBe(true);
    for (const c of more) expect(c.row.lift).toBeGreaterThan(1);
    for (const c of less) expect(c.row.lift).toBeLessThan(1);
    const size = (l: number) => Math.abs(Math.log(l));
    for (let i = 1; i < more.length; i++) expect(size(more[i - 1].row.lift)).toBeGreaterThanOrEqual(size(more[i].row.lift));
  });
  it("준비 중 차원은 카드에 나오지 않는다", () => {
    const d = data();
    const off = d.meta.dimensions.filter((x) => d.meta.features[x.key] !== true).map((x) => x.key);
    const { more, less, unsure } = selectSituationCards(d, "knee");
    for (const c of [...more, ...less, ...unsure]) expect(off).not.toContain(c.row.dimension);
  });
  it("참고 목록은 확실하지 않고 표본이 충분한 칸만, 개수 제한", () => {
    const d = data();
    const { unsure } = selectSituationCards(d, "knee", 3);
    expect(unsure.length).toBeLessThanOrEqual(3);
    for (const c of unsure) {
      expect(c.row.highlight).toBe(false);
      expect(c.row.low_sample).toBe(false);
      expect(selectLiftStep(c.row.lift, d.meta.display.lift_steps)).not.toBe(0);
    }
  });
  it("평소 분당 사용 = 이 상황 per_min ÷ 배수, 이름은 데이터에서", () => {
    const d = data();
    const c = selectSituationCards(d, "knee").more[0];
    expect(c.basePerMin).toBeCloseTo(c.row.per_min! / c.row.lift);
    expect(c.command).toBe(d.moves.find((m) => m.player_key === "knee" && m.move_key === c.row.move_key)!.command);
  });
  it("0배는 '덜 쓰는 상황'에 넣고 평소 분당 사용은 계산하지 않는다, 값 없음(null)은 어디에도 없다", () => {
    const r = raw();
    const rows = r["situational.json"].rows;
    const zero = rows.find((x: any) => x.player_key === "knee" && x.dimension === "timer");
    Object.assign(zero, { lift: 0, per_min: 0, highlight: true, low_sample: false });
    const none = rows.find((x: any) => x.player_key === "knee" && x.dimension === "hp_diff" && x !== zero);
    Object.assign(none, { lift: null, highlight: true });
    const d = data(r);
    const { more, less, unsure } = selectSituationCards(d, "knee");
    const key = (x: any) => `${x.move_key}|${x.dimension}|${x.bucket}`;
    const z = less.find((c) => key(c.row) === key(zero));
    expect(z).toBeDefined();
    expect(z!.basePerMin).toBeNull();
    expect(less[0]).toBe(z); // 가장 큰 감소
    for (const c of [...more, ...less, ...unsure]) expect(key(c.row)).not.toBe(key(none));
  });
  it("사용 순위에 없는 기술은 기술별 화면으로 보내지 않는다", () => {
    const r = raw();
    const u = r["usage.json"].usage;
    const gone = u.findIndex((x: any) => x.player_key === "knee");
    const key = u[gone].move_key;
    u.splice(gone, 1);
    const d = data(r);
    expect(hasMoveDetail(d, "knee", key)).toBe(false);
    expect(hasMoveDetail(d, "knee", u.find((x: any) => x.player_key === "knee").move_key)).toBe(true);
  });
});

describe("확인 전 안내와 데이터 부족 사유", () => {
  it("meta.notice가 있으면 상태에 실린다", () => {
    const r = raw();
    r["meta.json"].notice = "엔지니어 확인 전 · 리플레이 49경기에서 직접 계산한 값입니다";
    expect(selectDataStatus(data(r)).notice).toBe("엔지니어 확인 전 · 리플레이 49경기에서 직접 계산한 값입니다");
  });
  it("meta.notice가 없으면 null이다", () => {
    expect(selectDataStatus(data()).notice).toBeNull();
  });
  it("선수 data_note를 받고, 없으면 null이다", () => {
    const r = raw();
    r["players.json"].players[0].data_note = "리플레이 9경기 · 데이터 부족";
    const d = data(r);
    expect(d.players[0].data_note).toBe("리플레이 9경기 · 데이터 부족");
    expect(d.players[1].data_note).toBeNull();
  });
});

// 실제 데이터 폴더를 줄 때만 돈다: REAL_DATA_DIR=<폴더> npx vitest run src/data/selectors.test.ts
describe.skipIf(!process.env.REAL_DATA_DIR)("변환한 실제 데이터", () => {
  it("형식·참조 검사를 통과한다", () => {
    const dir = process.env.REAL_DATA_DIR!;
    const r = Object.fromEntries(FILE_NAMES.map((n) => [n, JSON.parse(readFileSync(join(dir, n), "utf8"))])) as any;
    const v = validateFiles(r);
    expect(v.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(v.ok).toBe(true);
  });
});

describe("홈의 더 자주 쓰는 상황", () => {
  it("감소 강조 행(0.7배)만 있으면 고르지 않는다", () => {
    const r = raw();
    const pk = r["players.json"].players[0].player_key;
    r["situational.json"].rows = r["situational.json"].rows
      .filter((x: any) => x.player_key !== pk)
      .concat([{ player_key: pk, move_key: r["moves.json"].moves.find((m: any) => m.player_key === pk).move_key, dimension: "timer", bucket: "le10", per_min: 0.5, lift: 0.7, lift_ci: [0.5, 0.9], highlight: true, n: 20, low_sample: false }]);
    const row = selectHomeSummary(data(r)).rows.find((x) => x.player.player_key === pk)!;
    expect(row.topSituation).toBeNull();
  });
});
