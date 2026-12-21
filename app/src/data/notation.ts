/**
 * 커맨드 표기(예: df+2,3) → 그림으로 그릴 조각.
 * 방향 f·b·u·d·df·db·uf·ub(대문자는 누르고 있기), 버튼 1~4(1+2는 동시), 쉼표는 이어 누르기.
 * 모르는 조각(WS, FC, qcf 등)은 글자 그대로 둔다. 데이터의 표기를 바꾸지 않고 보이는 방식만 바꾼다.
 */
export type Piece =
  | { t: "dir"; dir: string; hold: boolean }
  | { t: "btn"; on: number[] }
  | { t: "text"; text: string }
  | { t: "then" };

const DIRS = new Set(["f", "b", "u", "d", "df", "db", "uf", "ub"]);

/**
 * 대체 입력 나누기: "u+4 / uf+4", "u+4 or uf+4" → ["u+4", "uf+4"].
 * 공백으로 둘러싼 / 또는 or만 구분자로 본다("d/f" 같은 붙은 표기는 그대로 둔다).
 */
export function splitAlternatives(command: string): string[] {
  return command.split(/\s+(?:\/|or)\s+/i).map((s) => s.trim()).filter(Boolean);
}

export function parseCommand(command: string): Piece[] {
  const out: Piece[] = [];
  const steps = command.replace(/\s+/g, "").split(",").filter(Boolean);
  steps.forEach((step, i) => {
    if (i > 0) out.push({ t: "then" });
    let btn: number[] = [];
    const flush = () => {
      if (btn.length) out.push({ t: "btn", on: [...new Set(btn)].sort() });
      btn = [];
    };
    for (const raw of step.split("+")) {
      const part = raw.replace("/", "");
      if (/^[1-4]$/.test(part)) btn.push(Number(part));
      else if (DIRS.has(part.toLowerCase()) && (part === part.toLowerCase() || part === part.toUpperCase())) {
        flush();
        out.push({ t: "dir", dir: part.toLowerCase(), hold: part !== part.toLowerCase() });
      } else {
        // "WS4"처럼 글자 뒤에 버튼이 붙은 조각
        const m = /^([A-Za-z~.*]+)([1-4])$/.exec(part);
        flush();
        if (m) {
          out.push({ t: "text", text: m[1] });
          btn.push(Number(m[2]));
        } else if (part) out.push({ t: "text", text: part });
      }
    }
    flush();
  });
  return out;
}
