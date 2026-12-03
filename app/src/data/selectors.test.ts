import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FILE_NAMES } from "./schema";
import { validateFiles } from "./validate";
import { clipPlayback, selectHomeSummary, selectLiftStep } from "./selectors";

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
