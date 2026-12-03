import { fail, sameOrigin } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "BAD_ORIGIN");
  const sb = await supabaseServer();
  await sb.auth.signOut();
  return new Response(null, { status: 204 });
}
