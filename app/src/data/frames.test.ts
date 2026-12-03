import { describe, expect, it } from "vitest";
import { counterConflict, extraTags, frameNum, guardKind, punishLine, punishMove, showFrame, showStartup, stepHint } from "./frames";

describe("frames", () => {
  it("frameNum: 범위는 큰 값", () => {
    expect(frameNum("-13~-11")).toBe(-11);
    expect(frameNum("+27a")).toBe(27);
    expect(frameNum("−6")).toBe(-6);
    expect(frameNum(null)).toBeNull();
  });
  it("guardKind 경계", () => {
    expect(guardKind("-10")).toBe("punish");
    expect(guardKind("-9")).toBe("safe");
    expect(guardKind("+1")).toBe("plus");
    expect(guardKind("0")).toBe("plus");
  });
  it("표시", () => {
    expect(showFrame("+27a")).toBe("띄움");
    expect(showFrame("뜸")).toBe("띄움");
    expect(showFrame("+8")).toBe("+8");
    expect(showStartup("i13")).toBe("13F");
    expect(showStartup("i13~15")).toBe("13~15F");
  });
  it("확반 문장은 가드 값을 on_block에서 읽는다", () => {
    // 데이터 문장은 '막혀도 +1'이지만 가드가 -6이면 표와 같은 값으로
    expect(punishLine("확정반격 없음 (막혀도 +1)", "-6")).toEqual({ kind: "safe", label: "확반 없음", move: null, guard: "가드 -6" });
    // 데이터 문장은 '-10 확반'이지만 가드가 +1이면 확반 없음
    expect(punishLine("1 (가드 -10)", "+1")?.label).toBe("막혀도 상대 유리");
    expect(punishLine("1,2 (가드 -12)", "-10")).toEqual({ kind: "punish", label: "막으면 확반", move: "1,2", guard: "가드 -10" });
    expect(punishMove("확정반격 d+1 (가드 -10)")).toBe("d+1");
  });
  it("계산되는 태그는 뺀다", () => {
    expect(extraTags(["막혀도 유리", "카운터 시 띄움", "벽 꽝"])).toEqual(["벽 꽝"]);
  });
  it("확반 기술이 없으면 가드 숫자로", () => {
    expect(punishLine(null, "-13")?.label).toBe("막으면 확반 13F 이내");
    expect(punishLine(null, "-13~-11")?.label).toBe("막으면 확반 11F 이내");
  });
  it("대응 문장과 가드 어긋남", () => {
    expect(counterConflict("막고 잽", "+1")).toBe("가드 값과 다름");
    expect(counterConflict("막고 잽", "-10")).toBeNull();
    expect(counterConflict("막고 왼쪽 횡", "-6")).toBeNull();
    expect(counterConflict("뒤로 빠지기", "-10")).toBe("막으면 확반 가능");
    expect(counterConflict("앉아서 피하기", "-13")).toBeNull();
  });
  it("횡 입력 방향", () => {
    expect(stepHint("왼쪽 횡")).toBe("1P 위 · 2P 아래");
    expect(stepHint("해당 없음")).toBeNull();
  });
});
