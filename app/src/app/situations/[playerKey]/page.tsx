"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { SituationsView } from "@/components/SituationsView";

export default function SituationsPage() {
  const { playerKey } = useParams<{ playerKey: string }>();
  return (
    <Suspense>
      <SituationsView playerKey={playerKey} />
    </Suspense>
  );
}
