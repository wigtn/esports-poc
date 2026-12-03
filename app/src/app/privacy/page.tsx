/** 개인정보처리방침 (03 화면: /privacy, FR-026). 로그인 없이 볼 수 있다. 보관 기간은 PRD §4.3 표 */
import Link from "next/link";
import { getMe } from "@/lib/auth";

export const metadata = { title: "개인정보처리방침 · ULSAN 상대 분석" };

export default async function PrivacyPage() {
  const me = await getMe();
  return (
    <article className="doc">
      <h1>개인정보처리방침</h1>
      <p className="sub">시행일 2026년 12월 8일</p>

      <h2>수집하는 항목</h2>
      <p>이메일, 이름, 역할(선수·코치·관리자). 관리자가 초대할 때 넣은 값입니다. 비밀번호는 받지 않습니다.</p>
      <p>앱을 쓰면서 남는 기록: 로그인 시각, 코치 메모(작성자), 영상 재생 오류 기록.</p>

      <h2>쓰는 목적</h2>
      <p>게임단 구성원만 들어오게 하고, 역할에 맞는 기능을 보여 주며, 메모에 누가 썼는지 표시하는 데만 씁니다. 다른 곳에 넘기거나 광고에 쓰지 않습니다.</p>

      <h2>보관 기간</h2>
      <table className="atable">
        <thead><tr><th>항목</th><th>보관</th></tr></thead>
        <tbody>
          <tr><td>계정(이메일, 이름, 역할)</td><td>관리자가 접근을 해제하면 30일 뒤 삭제</td></tr>
          <tr><td>코치 메모</td><td>계속 보관. 작성자 계정이 지워지면 &ldquo;삭제된 사용자&rdquo;로 표시</td></tr>
          <tr><td>영상 재생 오류 기록</td><td>90일</td></tr>
        </tbody>
      </table>

      <h2>보관 위치</h2>
      <p>계정과 기록은 Supabase(일본 도쿄)에, 앱은 Vercel에 있습니다. 로그인 유지를 위한 쿠키와, 빠르게 열기 위한 분석 데이터 저장본이 브라우저에 남습니다. 로그아웃하면 저장본을 지웁니다.</p>

      <h2>유튜브 플레이어</h2>
      <p>
        영상은 유튜브 플레이어로 재생되며 <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">유튜브 서비스 약관</a>이 적용됩니다.
        재생할 때 Google이 수집하는 정보는 <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google 개인정보처리방침</a>을 따릅니다. 이 앱은 영상을 내려받거나 저장하지 않습니다.
      </p>

      <h2>열람·정정·삭제</h2>
      <p>자기 정보의 확인, 수정, 삭제는 게임단 관리자에게 요청합니다.</p>
      <p>개인정보 문의: 게임단 관리자 이메일(게임단이 정함)</p>

      <p><Link className="btn" href={me ? "/" : "/login"}>{me ? "홈으로" : "로그인으로"}</Link></p>
    </article>
  );
}
