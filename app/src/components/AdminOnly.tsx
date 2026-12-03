import Link from "next/link";
import type { ReactNode } from "react";
import { getMe } from "@/lib/auth";

/** 관리자 화면 공통: player·coach에게는 안내만 (03 no-permission) */
export async function AdminOnly({ children }: { children: ReactNode }) {
  const me = await getMe();
  if (me?.role !== "admin")
    return (
      <div className="state-msg">
        <p>관리자만 쓸 수 있는 화면입니다.</p>
        <Link className="btn" href="/">홈으로</Link>
      </div>
    );
  return <>{children}</>;
}
