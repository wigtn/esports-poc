import { describe, expect, it } from "vitest";
import { parseCommand, splitAlternatives } from "./notation";

describe("커맨드 표기 풀기", () => {
  it("방향+버튼, 이어 누르기", () => {
    expect(parseCommand("df+2,3")).toEqual([{ t: "dir", dir: "df", hold: false }, { t: "btn", on: [2] }, { t: "then" }, { t: "btn", on: [3] }]);
  });
  it("동시 버튼은 한 그림", () => {
    expect(parseCommand("3+4")).toEqual([{ t: "btn", on: [3, 4] }]);
    expect(parseCommand("b+1+2")).toEqual([{ t: "dir", dir: "b", hold: false }, { t: "btn", on: [1, 2] }]);
  });
  it("대문자는 누르고 있기, d/f는 df", () => {
    expect(parseCommand("F+2")[0]).toEqual({ t: "dir", dir: "f", hold: true });
    expect(parseCommand("d/f+1")[0]).toEqual({ t: "dir", dir: "df", hold: false });
  });
  it("모르는 조각은 글자로", () => {
    expect(parseCommand("WS4")).toEqual([{ t: "text", text: "WS" }, { t: "btn", on: [4] }]);
    expect(parseCommand("qcf+2")).toEqual([{ t: "text", text: "qcf" }, { t: "btn", on: [2] }]);
  });
});

describe("대체 입력 나누기", () => {
  it("공백으로 둘러싼 / 와 or 로 나눈다", () => {
    expect(splitAlternatives("u+4 / uf+4")).toEqual(["u+4", "uf+4"]);
    expect(splitAlternatives("u+4 or uf+4")).toEqual(["u+4", "uf+4"]);
  });
  it("붙은 d/f 와 단일 표기는 그대로 둔다", () => {
    expect(splitAlternatives("d/f+1")).toEqual(["d/f+1"]);
    expect(splitAlternatives("df+2,3")).toEqual(["df+2,3"]);
  });
  it("나눈 각 표기는 방향과 4 버튼으로 풀린다", () => {
    const [a, b] = splitAlternatives("u+4 / uf+4").map(parseCommand);
    expect(a).toEqual([{ t: "dir", dir: "u", hold: false }, { t: "btn", on: [4] }]);
    expect(b).toEqual([{ t: "dir", dir: "uf", hold: false }, { t: "btn", on: [4] }]);
  });
});
