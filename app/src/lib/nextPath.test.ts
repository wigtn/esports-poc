import { describe, expect, it } from "vitest";
import { safeNext } from "./nextPath";

describe("로그인 뒤 돌아갈 주소 (§4.5)", () => {
  it("앱 안 경로는 그대로", () => {
    expect(safeNext("/players/knee?move=f3")).toBe("/players/knee?move=f3");
    expect(safeNext("/situations/knee")).toBe("/situations/knee");
  });
  it("앱 밖으로 나가는 주소는 /", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "/\t/evil.com", "/%09/evil.com".replace("%09", "\t"), "https://evil.com", "evil.com", "/\n/evil.com", "", null, undefined])
      expect(safeNext(bad as string)).toBe("/");
  });
});
