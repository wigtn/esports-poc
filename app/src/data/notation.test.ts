import { describe, expect, it } from "vitest";
import { parseCommand } from "./notation";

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
