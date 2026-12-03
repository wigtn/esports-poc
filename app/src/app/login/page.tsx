import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { devRoles, getMe, safeNext } from "@/lib/auth";

export const metadata = { title: "로그인 · ULSAN 상대 분석" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await getMe()) redirect(next);
  return <LoginForm next={next} expired={sp.error === "expired"} devRoles={devRoles()} />;
}
