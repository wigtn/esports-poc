/**
 * 커맨드를 방향 화살표와 버튼 4개 배치 그림으로 보여 준다. 그림은 직접 그린 것이다(게임·다른 사이트의 그림을 쓰지 않는다).
 * 버튼 배치: 위 왼쪽 1, 위 오른쪽 2, 아래 왼쪽 3, 아래 오른쪽 4. 글자 표기는 화면 읽기 프로그램과 툴팁에 그대로 남긴다.
 * 크기는 글자 크기를 따른다(1em 기준). 대체 입력("u+4 / uf+4")은 각각 그리고 사이에 /를 둔다.
 */
import { Fragment } from "react";
import { parseCommand, splitAlternatives, type Piece } from "@/data/notation";

const ANGLE: Record<string, number> = { f: 0, df: 45, d: 90, db: 135, b: 180, ub: 225, u: 270, uf: 315 };
const POS: Record<number, [number, number]> = { 1: [7, 7], 2: [17, 7], 3: [7, 17], 4: [17, 17] };

function Pieces({ pieces }: { pieces: Piece[] }) {
  return (
    <>
      {pieces.map((p, i) =>
        p.t === "then" ? (
          <span key={i} className="cmdv-then" aria-hidden="true" />
        ) : p.t === "text" ? (
          <span key={i} className="cmdv-text" aria-hidden="true">{p.text}</span>
        ) : p.t === "dir" ? (
          <svg key={i} className={`cmdv-key cmdv-dir${p.hold ? " hold" : ""}`} viewBox="0 0 24 24" aria-hidden="true">
            <rect className="cap" x="1" y="1" width="22" height="22" rx="5" />
            <path className="arrow" d="M5 12h12M12.5 6.5 18 12l-5.5 5.5" transform={`rotate(${ANGLE[p.dir]} 12 12)`} />
          </svg>
        ) : (
          <svg key={i} className="cmdv-key cmdv-pad" viewBox="0 0 24 24" aria-hidden="true">
            <rect className="cap" x="1" y="1" width="22" height="22" rx="5" />
            {[1, 2, 3, 4].map((n) => (
              <circle key={n} className={p.on.includes(n) ? "on" : "off"} cx={POS[n][0]} cy={POS[n][1]} r="3.9" />
            ))}
          </svg>
        ),
      )}
    </>
  );
}

export function Cmd({ children, className, withText = false }: { children: string | null | undefined; className?: string; /** 그림 옆에 글자 표기도 보인다(기술 상세·함께 보기처럼 소리 내어 읽는 곳) */ withText?: boolean }) {
  if (!children) return null;
  const alts = splitAlternatives(children);
  return (
    <span className={`cmdv${className ? ` ${className}` : ""}`} role="img" aria-label={children} title={children}>
      {alts.map((a, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="cmdv-or" aria-hidden="true">/</span>}
          <Pieces pieces={parseCommand(a)} />
        </Fragment>
      ))}
      {withText && <span className="cmdv-raw" aria-hidden="true">{children}</span>}
    </span>
  );
}
