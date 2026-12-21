"""
replay_to_app.py 시험. 실제 선수 데이터 없이 가짜 리플레이 엑셀을 만들어 돌린다.

  python3 scripts/test_replay_to_app.py      (app 폴더에서, openpyxl 필요)

만든 출력 폴더는 TEST_KEEP_OUT=<폴더>를 주면 남는다. 그 폴더로 앱 업로드 검사도 돌릴 수 있다:
  REAL_DATA_DIR=<폴더> npx vitest run src/data/selectors.test.ts
"""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "replay_to_app.py")
spec = importlib.util.spec_from_file_location("replay_to_app", SCRIPT)
r2a = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r2a)


def make_game(path, when, moves, with_distance):
    """한 경기: 라운드 3개, 라운드마다 40초(2,400프레임). moves는 (라운드, 프레임 위치, 커맨드) 목록"""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "videos"
    ws.append(["game_result_time_kst", "target_irony_slot"])
    ws.append([when, "1P"])
    rd = wb.create_sheet("rounds")
    rd.append(["round", "irony_winner_slot"])
    for rn, w in [(1, "1P"), (2, "2P"), (3, "1P")]:
        rd.append([rn, w])
    inp = wb.create_sheet("inputs")
    inp.append(["irony_row", "round", "match_phase", "frames_left_in_round", "p1_hp", "p2_hp"])
    pos = wb.create_sheet("positions")
    pos.append(["irony_row", "ground_xy_game_units"])
    row = 0
    starts = {}
    for rn in (1, 2, 3):
        starts[rn] = row
        for i in range(2400):
            inp.append([row, rn, "mid_round", 3600 - i, 190 - i // 40, 190 - i // 30])
            pos.append([row, (100 + (i % 300)) if with_distance else None])
            row += 1
    md = wb.create_sheet("move_detect")
    md.append(["irony_row", "move_id", "move_name"])
    for rn, at, cmd in moves:
        md.append([starts[rn] + at, cmd, None])
    wb.save(path)


def run(replays, out, extra=()):
    subprocess.run([sys.executable, SCRIPT, "--replays", replays, "--out", out, *extra], check=True, capture_output=True, text=True)
    return {n: json.load(open(os.path.join(out, n), encoding="utf-8")) for n in os.listdir(out) if n.endswith(".json")}


class ReplayToApp(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.rep = os.path.join(self.tmp, "replays")
        os.makedirs(self.rep)

    def tearDown(self):
        keep = os.environ.get("TEST_KEEP_OUT")
        if keep and os.path.isdir(os.path.join(self.tmp, "out")):
            shutil.rmtree(keep, ignore_errors=True)
            shutil.copytree(os.path.join(self.tmp, "out"), keep)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def games(self, with_distance):
        mv = [(rn, at, c) for rn in (1, 2, 3) for at, c in [(100, "f+4"), (700, "F+4"), (1300, "f+4"), (1900, "d+4")]]
        for gi in range(4):
            make_game(os.path.join(self.rep, f"g{gi}.xlsx"), f"2026-11-2{gi}T10:00:00", mv, with_distance)

    def test_no_distance_values(self):
        """위치 값이 없어도 변환이 끝나고 거리만 제공하지 않는다"""
        self.games(with_distance=False)
        out = run(self.rep, os.path.join(self.tmp, "out"))
        for n in ["meta.json", "players.json", "videos.json", "clips.json", "moves.json", "usage.json", "patterns.json", "situational.json"]:
            self.assertIn(n, out)
        self.assertFalse(out["meta.json"]["features"]["distance"])
        self.assertFalse(any(r["dimension"] == "distance" for r in out["situational.json"]["rows"]))

    def test_hold_input_keeps_its_own_key(self):
        """f+4와 F+4는 다른 키를 받고 집계와 참조가 따로 남는다"""
        self.games(with_distance=True)
        out = run(self.rep, os.path.join(self.tmp, "out"))
        keys = [m["move_key"] for m in out["moves.json"]["moves"]]
        self.assertEqual(len(keys), len(set(keys)))
        cmd2key = {m["command"]: m["move_key"] for m in out["moves.json"]["moves"]}
        self.assertNotEqual(cmd2key["f+4"], cmd2key["F+4"])
        count = {u["move_key"]: u["count"] for u in out["usage.json"]["usage"]}
        self.assertEqual(count[cmd2key["f+4"]], 4 * 3 * 2)
        self.assertEqual(count[cmd2key["F+4"]], 4 * 3)
        used = {r["move_key"] for r in out["situational.json"]["rows"]} | {p["move_key"] for p in out["patterns.json"]["patterns"]}
        self.assertTrue(used <= set(keys))

    def test_key_of(self):
        self.assertEqual(r2a.key_of("df+2,3"), "df2_3")
        self.assertNotEqual(r2a.key_of("f+4"), r2a.key_of("F+4"))

    def test_same_direction(self):
        """감소는 두 절반 모두 1 미만일 때만. 1.0과 0.4는 같은 방향이 아니다"""
        self.assertFalse(r2a.same_direction(0.6, 1.0, 0.4))
        self.assertTrue(r2a.same_direction(0.6, 0.8, 0.4))
        self.assertFalse(r2a.same_direction(1.5, 1.0, 2.0))
        self.assertTrue(r2a.same_direction(1.5, 1.2, 2.0))
        self.assertFalse(r2a.same_direction(1.5, None, 2.0))


if __name__ == "__main__":
    unittest.main()
