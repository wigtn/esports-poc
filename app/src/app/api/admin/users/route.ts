/** 사용자 목록 (FR-024) */
import { adminGuard } from "@/lib/adminApi";
import { fail } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const g = await adminGuard(req);
  if (g.res) return g.res;
  const [{ data: profiles, error }, { data: invites }, auth] = await Promise.all([
    g.admin.from("profiles").select("user_id, email, name, role, revoked_at, created_at").order("created_at", { ascending: false }),
    g.admin.from("invites").select("email, accepted_at"),
    g.admin.auth.admin.listUsers({ perPage: 1000 }),
  ]);
  if (error) return fail(500, "DB");
  const lastSignIn = new Map((auth.data?.users ?? []).map((u) => [u.id, u.last_sign_in_at ?? null]));
  const accepted = new Map((invites ?? []).map((i) => [i.email, i.accepted_at]));
  return Response.json({
    items: profiles.map((p) => ({
      id: p.user_id, name: p.name, email: p.email, role: p.role,
      acceptedAt: accepted.get(p.email) ?? (lastSignIn.get(p.user_id) ? p.created_at : null),
      revokedAt: p.revoked_at,
      deleteAt: p.revoked_at ? new Date(Date.parse(p.revoked_at) + 30 * 86400_000).toISOString() : null,
      lastSignInAt: lastSignIn.get(p.user_id) ?? null,
      me: p.user_id === g.me.id,
    })),
  });
}
