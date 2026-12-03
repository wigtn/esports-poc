import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FILE_NAMES, type FileName } from "./schema";
import { validateFiles } from "./validate";

const DIR = join(import.meta.dirname, "..", "..", "fixtures", "sample");
const load = () =>
  Object.fromEntries(FILE_NAMES.map((n) => [n, JSON.parse(readFileSync(join(DIR, n), "utf8"))])) as Record<FileName, any>;

const errorsOf = (raw: Record<FileName, any>) => validateFiles(raw).issues.filter((i) => i.level === "error");

describe("샘플 데이터", () => {
  it("형식·참조 검사를 통과한다", () => {
    const r = validateFiles(load());
    expect(r.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it("게임단 명단 그대로다", () => {
    const r = validateFiles(load());
    if (!r.ok) throw new Error("검사 실패");
    expect(r.data.players.map((p) => `${p.name}/${p.character_name}`)).toEqual([
      "무릎/브라이언", "로하이/브라이언", "물골드/파쿠람", "랑추/파쿠람", "ARSLAN ASH/자피나",
    ]);
    expect(r.data.meta.self.character_name).toBe("드라구노프");
  });
  it("준비 중 차원이 1개 이상 있다", () => {
    const r = validateFiles(load());
    if (!r.ok) throw new Error("검사 실패");
    expect(Object.values(r.data.meta.features).filter((v) => !v).length).toBeGreaterThan(0);
  });
});

describe("1단계 형식 검사", () => {
  it("파일이 빠지면 막는다", () => {
    const raw = load();
    delete (raw as any)["usage.json"];
    expect(errorsOf(raw).some((e) => e.file === "usage.json")).toBe(true);
  });
  it("키에 커맨드 표기를 넣으면 막는다 (참조 검사 7)", () => {
    const raw = load();
    raw["moves.json"].moves[0].move_key = "df+2,3";
    expect(errorsOf(raw).some((e) => e.file === "moves.json" && e.where.includes("move_key"))).toBe(true);
  });
  it("시간대 없는 만든 시각은 막는다", () => {
    const raw = load();
    raw["meta.json"].generated_at = "2026-11-20T14:02:00";
    expect(errorsOf(raw).some((e) => e.where === "generated_at")).toBe(true);
  });
  it("프레임은 문자열 그대로 받는다", () => {
    const raw = load();
    raw["moves.json"].moves[0].on_block = "-13~-11";
    raw["moves.json"].moves[1].on_block = -13;
    const r = validateFiles(raw);
    if (!r.ok) throw new Error("검사 실패");
    expect(r.data.moves[0].on_block).toBe("-13~-11");
    expect(r.data.moves[1].on_block).toBe("-13");
  });
});

describe("경고", () => {
  it("읽지 않는 필드를 알려 주고 올리기는 막지 않는다", () => {
    const raw = load();
    raw["moves.json"].moves.forEach((m: any) => {
      m.counter_text = m.counter_summary; // 이름이 바뀐 경우
      delete m.counter_summary;
    });
    const r = validateFiles(raw);
    expect(r.ok).toBe(true);
    expect(r.issues.some((i) => i.level === "warning" && i.where === "moves[].counter_text")).toBe(true);
    expect(r.issues.some((i) => i.level === "warning" && i.where === "counter_summary" && i.message.startsWith("채움 0%"))).toBe(true);
  });
});

describe("2단계 참조 검사", () => {
  it("1. 없는 영상을 가리키는 클립", () => {
    const raw = load();
    raw["clips.json"].clips[0].video_key = "v99";
    expect(errorsOf(raw).some((e) => e.message.includes("videos에 없는 영상"))).toBe(true);
  });
  it("2. moves에 없는 기술의 사용량", () => {
    const raw = load();
    raw["usage.json"].usage[0].move_key = "nope";
    expect(errorsOf(raw).some((e) => e.file === "usage.json")).toBe(true);
  });
  it("3. 준비 중 차원은 행이 없어도 통과하고, 행이 있으면 막는다", () => {
    const raw = load();
    const row = { ...raw["situational.json"].rows[0], dimension: "distance", bucket: "close" };
    raw["situational.json"].rows.push(row);
    expect(errorsOf(raw).some((e) => e.message.includes("준비 중(features false) 차원에 행"))).toBe(true);
  });
  it("3. 준비 중 → 제공 전환은 데이터만으로 된다", () => {
    const raw = load();
    raw["meta.json"].features.distance = true;
    const base = raw["situational.json"].rows[0];
    for (const b of ["close", "mid", "far"]) raw["situational.json"].rows.push({ ...base, dimension: "distance", bucket: b });
    expect(errorsOf(raw)).toEqual([]);
  });
  it("3. features와 dimensions의 키가 다르면 막는다", () => {
    const raw = load();
    raw["meta.json"].features.unknown_dim = true;
    expect(errorsOf(raw).some((e) => e.where === "features.unknown_dim")).toBe(true);
  });
  it("4. 차원에 없는 구간", () => {
    const raw = load();
    raw["clips.json"].clips[0].context.timer = "s99";
    expect(errorsOf(raw).some((e) => e.message.includes("timer 차원에 없는 구간"))).toBe(true);
  });
  it("5. 기술 시작이 구간 밖", () => {
    const raw = load();
    const c = raw["clips.json"].clips[0];
    c.move_start_sec = c.window_end_sec + 1;
    expect(errorsOf(raw).some((e) => e.message.includes("window_start_sec ≤ move_start_sec"))).toBe(true);
  });
  it("6. players에 없는 선수의 기술", () => {
    const raw = load();
    raw["moves.json"].moves.push({ ...raw["moves.json"].moves[0], player_key: "ghost" });
    expect(errorsOf(raw).some((e) => e.message.includes("players에 없는 선수"))).toBe(true);
  });
  it("6. 기술 0개 선수는 경고만", () => {
    const raw = load();
    raw["players.json"].players.push({ ...raw["players.json"].players[0], player_key: "newbie", name: "새 선수", order: 6 });
    const r = validateFiles(raw);
    expect(r.ok).toBe(true);
    expect(r.issues.some((i) => i.level === "warning" && i.message.includes("기술이 0개"))).toBe(true);
  });
  it("7. 키가 겹치면 막는다", () => {
    const raw = load();
    raw["clips.json"].clips[1].clip_id = raw["clips.json"].clips[0].clip_id;
    expect(errorsOf(raw).some((e) => e.message.startsWith("키가 겹칩니다"))).toBe(true);
  });
  it("8. 밀리초로 넣은 시각은 막는다", () => {
    const raw = load();
    const c = raw["clips.json"].clips[0];
    c.window_start_sec *= 1000;
    c.move_start_sec *= 1000;
    c.window_end_sec *= 1000;
    expect(errorsOf(raw).some((e) => e.message.includes("1~30초"))).toBe(true);
  });
  it("9. time_base youtube인데 오프셋이 있으면 경고", () => {
    const raw = load();
    raw["meta.json"].time_base = "youtube";
    const r = validateFiles(raw);
    expect(r.issues.some((i) => i.level === "warning" && i.message.includes("time_base가 youtube"))).toBe(true);
  });
  it("선수 6명, 같은 캐릭터 3명도 코드 수정 없이 통과한다", () => {
    const raw = load();
    const src = raw["players.json"].players[0];
    raw["players.json"].players.push({ ...src, player_key: "p6", name: "여섯째", order: 6 });
    for (const m of raw["moves.json"].moves.filter((m: any) => m.player_key === src.player_key))
      raw["moves.json"].moves.push({ ...m, player_key: "p6" });
    expect(errorsOf(raw)).toEqual([]);
  });
});
