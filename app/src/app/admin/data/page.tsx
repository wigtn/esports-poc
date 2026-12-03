import { AdminData } from "@/components/AdminData";
import { AdminOnly } from "@/components/AdminOnly";

export const metadata = { title: "데이터 교체 · ULSAN 상대 분석" };

export default function Page() {
  return <AdminOnly><AdminData /></AdminOnly>;
}
