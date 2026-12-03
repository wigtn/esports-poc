"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useActiveData } from "./ActiveDataProvider";
import { selectPlayers } from "@/data/selectors";

/** 메뉴의 "선수 분석", "상황별 분석"은 players 첫 번째 선수로 연다 (01-IA) */
export function FirstPlayerRedirect({ base }: { base: "/players" | "/situations" }) {
  const { state } = useActiveData();
  const router = useRouter();
  useEffect(() => {
    if (state.status !== "success") return;
    const first = selectPlayers(state.data)[0];
    if (first) router.replace(`${base}/${first.player_key}`);
  }, [state, base, router]);
  if (state.status === "success" && !state.data.players.length)
    return <p className="state-msg">아직 데이터가 없습니다. 관리자가 데이터를 올리면 여기에 나옵니다.</p>;
  if (state.status === "error") return <p className="state-msg">분석 데이터를 받지 못했습니다.</p>;
  return <p className="state-msg">불러오는 중</p>;
}
