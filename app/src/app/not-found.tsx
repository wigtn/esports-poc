import Link from "next/link";

export default function NotFound() {
  return (
    <div className="state-msg">
      <p>없는 화면입니다. 주소를 확인하거나 상대 요약으로 돌아가세요.</p>
      <Link className="btn" href="/">
        상대 요약으로
      </Link>
    </div>
  );
}
