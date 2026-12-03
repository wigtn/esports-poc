/**
 * 프레임 표시 규칙 (12/3 평가 반영).
 * 대응 띠의 확반 문구와 프레임 표가 서로 다른 말을 하지 않도록, 가드 숫자는 늘 on_block 한 곳에서 읽는다.
 * 데이터에 손으로 적힌 punish 문장은 "무엇으로 확반하나"(기술)만 가져다 쓴다.
 */

/** 프레임 글자를 숫자로. "-13~-11"처럼 범위면 상대에게 가장 덜 불리한 값(큰 값)을 쓴다 */
export function frameNum(v: string | null | undefined): number | null {
  if (!v) return null;
  const nums = [...v.replace(/−/g, "-").matchAll(/[+-]?\d+/g)].map((m) => Number(m[0]));
  return nums.length ? Math.max(...nums) : null;
}

/** 띄우는 기술인가: 프레임 표기의 a(airborne) 꼬리 또는 '뜸/띄움' */
export const isLaunch = (v: string | null | undefined) => !!v && (/\d\s*a$/i.test(v.trim()) || /뜸|띄/.test(v));

/** 히트·카운터 칸 표시: 띄우면 숫자 대신 '띄움' */
export const showFrame = (v: string | null | undefined) => (!v ? "—" : isLaunch(v) ? "띄움" : v.replace(/−/g, "-"));

/** 발생 표시: i13 → 13F, i13~15 → 13~15F */
export const showStartup = (v: string | null | undefined) => (!v ? "—" : `${v.replace(/^i/i, "").replace(/F$/i, "")}F`);

export type GuardKind = "punish" | "safe" | "plus";

/** 가드 값의 뜻: -10 이하 = 확반, -1~-9 = 확반 없음, 0 이상 = 막혀도 상대 유리 */
export function guardKind(onBlock: string | null | undefined): GuardKind | null {
  const n = frameNum(onBlock);
  if (n === null) return null;
  return n <= -10 ? "punish" : n < 0 ? "safe" : "plus";
}

/** punish 문장에서 확반 기술만: "확정반격 1,2 (가드 -12)" → "1,2". 없으면 null */
export function punishMove(punish: string | null | undefined): string | null {
  if (!punish) return null;
  const how = punish.replace(/^확정반격|^확반/, "").replace(/\(.*?\)/g, "").trim();
  return how && !/없음|불가/.test(how) ? how : null;
}

/** 대응 띠에 쓰는 확반 한 줄. 가드 숫자는 on_block에서만 */
export function punishLine(punish: string | null | undefined, onBlock: string | null | undefined) {
  const kind = guardKind(onBlock);
  if (!kind) return null;
  const guard = `가드 ${onBlock!.replace(/−/g, "-")}`;
  if (kind === "plus") return { kind, label: "막혀도 상대 유리", move: null, guard };
  if (kind === "safe") return { kind, label: "확반 없음", move: null, guard };
  // 데이터에 확반 기술이 없으면 지어내지 않고 가드 숫자로 쓸 수 있는 만큼만: "13F 이내"
  const mv = punishMove(punish);
  // 지시가 아니라 사실로 읽히게 "막으면 …"(대응 문장이 따로 있을 때 답이 둘로 보이지 않게)
  return { kind, label: mv ? "막으면 확반" : `막으면 확반 ${-frameNum(onBlock)!}F 이내`, move: mv, guard };
}

/**
 * 대응 문장과 가드 값의 어긋남(데이터 확인용, 코치·관리자 화면에만 보인다).
 *  - 막고 반격하라는데(잽·반격·확반·바로) 가드가 확반 구간이 아님 → "가드 값과 다름"
 *  - 빠지거나 횡으로 피하라는데 가드가 확반 구간 → "막으면 확반 가능" (앉기는 헛친 뒤 띄울 수 있어 뺀다)
 */
export function counterConflict(counter: string | null | undefined, onBlock: string | null | undefined): string | null {
  const k = guardKind(onBlock);
  if (!counter || k === null) return null;
  if (/막고/.test(counter) && /잽|반격|확반|바로/.test(counter) && k !== "punish") return "가드 값과 다름";
  if (/빠지|횡|백대시/.test(counter) && !/앉/.test(counter) && k === "punish") return "막으면 확반 가능";
  return null;
}

/** 횡 방향은 1P/2P에 따라 누르는 방향이 반대: 왼쪽 횡 = 1P 위 · 2P 아래 */
export function stepHint(text: string | null | undefined) {
  if (!text) return null;
  if (/왼/.test(text)) return "1P 위 · 2P 아래";
  if (/오른/.test(text)) return "1P 아래 · 2P 위";
  return null;
}

/** 프레임 값에서 다시 계산되는 태그는 데이터에 적힌 것을 쓰지 않는다(표와 어긋나지 않게) */
const DERIVED = new Set(["막혀도 유리", "카운터 시 띄움", "히트 시 띄움"]);
export const extraTags = (tags: string[]) => tags.filter((t) => !DERIVED.has(t));
