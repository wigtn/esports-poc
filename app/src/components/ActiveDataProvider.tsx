"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { loadActiveData, type ActiveState } from "@/data/activeData";

type Ctx = { state: ActiveState; reload: () => void; newVersion: string | null };
const Ctx = createContext<Ctx>({ state: { status: "loading" }, reload: () => {}, newVersion: null });

export function ActiveDataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ActiveState>({ status: "loading" });
  const [newVersion, setNewVersion] = useState<string | null>(null);
  const loadedId = useRef<string | null>(null);
  const seq = useRef(0);
  const reload = useCallback(() => {
    setNewVersion(null);
    setState({ status: "loading" });
    const mine = ++seq.current;
    loadActiveData().then((s) => mine === seq.current && setState(s)); // 늦게 온 이전 응답은 버린다
  }, []);
  useEffect(() => {
    let alive = true;
    loadActiveData().then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    loadedId.current = state.status === "success" ? state.versionId : null;
  }, [state]);

  // 새 데이터 알림 (FR-025): 60초마다 활성 버전만 확인한다. 보던 화면은 그대로 두고 띠만 띄운다
  useEffect(() => {
    const id = window.setInterval(async () => {
      if (document.hidden) return; // 데이터가 없던 화면도 첫 버전이 올라오면 알린다
      try {
        const r = await fetch("/api/data/active?head=1", { cache: "no-store" });
        if (!r.ok) return;
        const j = (await r.json()) as { versionId: string; version?: string };
        if (j.versionId && j.versionId !== loadedId.current) setNewVersion(j.version ?? "");
      } catch {}
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  return <Ctx.Provider value={{ state, reload, newVersion }}>{children}</Ctx.Provider>;
}

export const useActiveData = () => useContext(Ctx);
