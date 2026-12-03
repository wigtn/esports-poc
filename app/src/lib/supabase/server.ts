import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** 요청한 사람의 세션으로 붙는 서버용 클라이언트. RLS가 그대로 걸린다 */
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // 서버 컴포넌트에서는 쿠키를 못 쓴다. 세션 갱신은 proxy가 맡는다
        }
      },
    },
  });
}
