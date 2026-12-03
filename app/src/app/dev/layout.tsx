/** 개발용 화면(/dev/*)은 배포본에서 열리지 않게 한다 (12/3 QA) */
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

export default function DevLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();
  return children;
}
