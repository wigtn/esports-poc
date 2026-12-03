import type { AnalysisData } from "@/data/schema";

export type MemoRow = { id: string; target_type: "move" | "clip"; player_key: string; move_key: string; clip_id: string | null; body: string; author_id: string | null; data_version: string; created_at: string; updated_at: string };

export const isStale = (d: AnalysisData | null, r: Pick<MemoRow, "player_key" | "move_key" | "clip_id">) =>
  !d || !d.moves.some((m) => m.player_key === r.player_key && m.move_key === r.move_key) || (!!r.clip_id && !d.clips.some((c) => c.clip_id === r.clip_id));

export async function toItem(r: MemoRow, meId: string, name: (id: string | null) => string | null, d: AnalysisData | null) {
  return {
    id: r.id, targetType: r.target_type, playerKey: r.player_key, moveKey: r.move_key, clipId: r.clip_id, body: r.body,
    authorId: r.author_id, authorName: name(r.author_id), mine: r.author_id === meId, createdAt: r.created_at, updatedAt: r.updated_at,
    dataVersion: r.data_version, stale: isStale(d, r),
  };
}

