import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { ActiveDataProvider } from "@/components/ActiveDataProvider";
import { AppBar } from "@/components/AppBar";
import { MeProvider } from "@/components/MeProvider";
import { guestMode } from "@/lib/guest";
import { SignOutRevoked } from "@/components/SignOutRevoked";
import { sessionState } from "@/lib/auth";
import { memoEnabled } from "@/lib/settings";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "ULSAN 상대 분석",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { me, hasSession } = await sessionState();
  const memo = me ? await memoEnabled() : false;
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        {/* 시안 비교용(임시): 기본은 밝은 화면, ?look=dark 로 어두운 화면. 하나로 정하면 지운다 */}
        <script dangerouslySetInnerHTML={{ __html: "try{var l=new URLSearchParams(location.search).get('look');if(l)sessionStorage.setItem('look',l);l=l||sessionStorage.getItem('look');if(l==='dark')document.documentElement.dataset.look=l}catch(e){}" }} />
      </head>
      <body>
        {me ? (
          <MeProvider value={{ me, memoEnabled: memo, guest: guestMode() }}>
            <ActiveDataProvider>
              <Suspense>
                <AppBar />
              </Suspense>
              <main className="main">{children}</main>
            </ActiveDataProvider>
          </MeProvider>
        ) : (
          // 로그인 전(로그인·개인정보처리방침): 머리줄과 데이터 없이
          <main className="main">{hasSession ? <SignOutRevoked /> : children}</main>
        )}
      </body>
    </html>
  );
}
