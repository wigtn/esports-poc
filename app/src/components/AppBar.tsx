"use client";

/**
 * 화면 맨 위 한 줄 (12/3 재디자인).
 * 따로 놀던 앱 머리줄과 선수 탭 줄을 하나로 합쳤다.
 *   왼쪽: 메뉴 단추(서랍) → 선수 분석·상황별 분석이면 선수 탭, 다른 화면이면 화면 이름
 *   오른쪽: 선수 화면에서만 "기술별 / 상황별" 전환
 * 데이터 버전·만든 시각·샘플·준비 중(FR-013)과 계정·로그아웃은 메뉴 서랍 아래에 모았다.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { clearActiveCache } from "@/data/activeData";
import { selectDataStatus, selectPlayers } from "@/data/selectors";
import { useActiveData } from "./ActiveDataProvider";
import { ROLE_LABEL, useSession } from "./MeProvider";

const MENU = [
  { href: "/", label: "상대 요약", match: (p: string) => p === "/" },
  { href: "/players", label: "기술별 분석", match: (p: string) => p.startsWith("/players") },
  { href: "/situations", label: "상황별 분석", match: (p: string) => p.startsWith("/situations") },
];

const TITLES: [RegExp, string][] = [
  [/^\/$/, "상대 요약"],
  [/^\/admin\/data/, "데이터 교체"],
  [/^\/admin\/users/, "사용자"],
  [/^\/privacy/, "개인정보처리방침"],
  [/^\/(practice|quiz|together)(\/|$)/, "없는 화면"],
];

export function AppBar() {
  const path = usePathname() ?? "/";
  const { state, newVersion, reload } = useActiveData();
  const { me } = useSession();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const router = useRouter();

  // 화면을 옮기면 서랍을 닫는다
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    // 열면 초점을 서랍 안으로, Tab은 서랍 안에서만 돈다
    const first = setTimeout(() => drawerRef.current?.querySelector<HTMLElement>(".drawer-nav a")?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); setOpen(false); btnRef.current?.focus(); return; }
      if (e.key !== "Tab" || !drawerRef.current) return;
      const items = [...drawerRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
      if (!items.length) return;
      const [a, z] = [items[0], items[items.length - 1]];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      else if (!drawerRef.current.contains(document.activeElement)) { e.preventDefault(); a.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => { clearTimeout(first); window.removeEventListener("keydown", onKey); };
  }, [open]);

  // 기술별 ↔ 상황별을 오갈 때 고른 기술(?move)을 들고 간다
  const switchView = (e: MouseEvent, to: "players" | "situations") => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || !playerKey) return;
    e.preventDefault();
    const sp = new URLSearchParams(window.location.search);
    const mv = sp.get("move") ?? sp.get("focus");
    router.push(`/${to}/${playerKey}${mv && to === "players" ? `?move=${encodeURIComponent(mv)}` : ""}${mv && to === "situations" ? `?focus=${encodeURIComponent(mv)}` : ""}`);
  };

  const m = path.match(/^\/(players|situations)\/([^/]+)/);
  const view = m?.[1] as "players" | "situations" | undefined;
  const playerKey = m ? decodeURIComponent(m[2]) : undefined;
  const data = state.status === "success" ? state.data : null;
  const st = data ? selectDataStatus(data) : null;
  const title = TITLES.find(([re]) => re.test(path))?.[1];

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    await clearActiveCache();
    window.location.href = "/login";
  };

  return (
    <>
      <header className="bar">
        <button
          ref={btnRef}
          className="bar-menu"
          type="button"
          aria-label="메뉴"
          aria-expanded={open}
          aria-controls="app-drawer"
          onClick={() => setOpen(true)}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5.5h14M3 10h14M3 14.5h14" /></svg>
        </button>
        <Link className="bar-brand" href="/" aria-label="ULSAN 상대 분석, 상대 요약으로">ULSAN</Link>

        {view && playerKey && data ? (
          <nav className="bar-tabs" aria-label="선수">
            {selectPlayers(data).map((p) => (
              <Link
                key={p.player_key}
                href={`/${view}/${p.player_key}`}
                aria-current={p.player_key === playerKey ? "page" : undefined}
              >
                {p.name}
                <small>{p.character_name}</small>
              </Link>
            ))}
          </nav>
        ) : (
          <span className="bar-title">{title ?? ""}</span>
        )}

        {view && playerKey && (
          <div className="bar-end">
            <nav className="seg" aria-label="보기">
              <Link href={`/players/${playerKey}`} onClick={(e) => switchView(e, "players")} aria-current={view === "players" ? "page" : undefined}>기술별</Link>
              <Link href={`/situations/${playerKey}`} onClick={(e) => switchView(e, "situations")} aria-current={view === "situations" ? "page" : undefined}>상황별</Link>
            </nav>
          </div>
        )}
      </header>

      {newVersion !== null && (
        <div className="newdata" role="status">
          <span>새 데이터{newVersion && ` v${newVersion.replace(/^v/i, "")}`}가 있습니다. 보던 장면은 그대로 둡니다.</span>
          <button className="btn" type="button" onClick={reload}>새로 불러오기</button>
        </div>
      )}

      {/* 메뉴 서랍 */}
      <div className="drawer-back" data-open={open} onClick={() => setOpen(false)} />
      <aside ref={drawerRef} id="app-drawer" className="drawer" data-open={open} inert={!open} aria-label="메뉴">
        <div className="drawer-head">
          <span>ULSAN 상대 분석</span>
          <button className="linkbtn" type="button" onClick={() => { setOpen(false); btnRef.current?.focus(); }}>닫기</button>
        </div>
        <nav className="drawer-nav" aria-label="주 메뉴">
          {MENU.map((x) => (
            <Link
              key={x.href}
              href={playerKey && (x.href === "/players" || x.href === "/situations") ? `${x.href}/${playerKey}` : x.href}
              aria-current={x.match(path) ? "page" : undefined}
            >
              {x.label}
            </Link>
          ))}
        </nav>
        {me.role === "admin" && (
          <nav className="drawer-nav" aria-label="관리">
            <p className="drawer-label">관리</p>
            <Link href="/admin/data" aria-current={path.startsWith("/admin/data") ? "page" : undefined}>데이터 교체</Link>
            <Link href="/admin/users" aria-current={path.startsWith("/admin/users") ? "page" : undefined}>사용자</Link>
          </nav>
        )}
        <div className="drawer-foot">
          <dl className="kvline num" aria-live="polite">
            {st ? (
              <>
                <div><dt>데이터</dt><dd>{st.versionText}{st.isSample && " · 샘플"}</dd></div>
                {st.notice && <div><dt>안내</dt><dd>{st.notice}</dd></div>}
                <div><dt>만든 시각</dt><dd>{st.generatedText}</dd></div>
                <div><dt>준비 중</dt><dd>{st.pendingCount > 0 ? `${st.pendingCount}개 (${st.pendingNames.join(", ")})` : "없음"}</dd></div>
              </>
            ) : (
              <div><dt>데이터</dt><dd>{state.status === "loading" ? "불러오는 중" : "없음"}</dd></div>
            )}
          </dl>
          <div className="drawer-me">
            <span>{me.name} <small>{ROLE_LABEL[me.role]}</small></span>
            <button className="linkbtn" type="button" onClick={logout}>로그아웃</button>
          </div>
          <Link className="drawer-privacy" href="/privacy">개인정보처리방침</Link>
        </div>
      </aside>
    </>
  );
}
