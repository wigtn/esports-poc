"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { PlayerView } from "@/components/PlayerView";

export default function PlayerPage() {
  const { playerKey } = useParams<{ playerKey: string }>();
  return (
    <Suspense>
      <PlayerView playerKey={playerKey} />
    </Suspense>
  );
}
