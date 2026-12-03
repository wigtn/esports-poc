import { AdminOnly } from "@/components/AdminOnly";
import { AdminUsers } from "@/components/AdminUsers";

export const metadata = { title: "사용자 · ULSAN 상대 분석" };

export default function Page() {
  return <AdminOnly><AdminUsers /></AdminOnly>;
}
