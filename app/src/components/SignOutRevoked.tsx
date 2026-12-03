"use client";

/** 세션은 남았는데 접근이 해제된 계정: 세션과 브라우저 저장본을 지우고 로그인 화면으로 (§4.5) */
import { useEffect } from "react";
import { clearActiveCache } from "@/data/activeData";

export function SignOutRevoked() {
  useEffect(() => {
    void (async () => {
      await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
      await clearActiveCache();
      window.location.replace("/login");
    })();
  }, []);
  return <p className="state-msg">로그인 화면으로 이동합니다.</p>;
}
