"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Me } from "@/lib/auth";

/** guest: 둘러보기 모드(시험 계정) */
export type Session = { me: Me; memoEnabled: boolean; guest: boolean };
const Ctx = createContext<Session | null>(null);

export function MeProvider({ value, children }: { value: Session; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** 로그인한 사람과 메모 켜짐 여부. 로그인 뒤 화면에서만 쓴다 */
export function useSession(): Session {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession은 로그인 뒤 화면에서만 씁니다");
  return v;
}

export const ROLE_LABEL = { player: "선수", coach: "코치", admin: "관리자" } as const;
