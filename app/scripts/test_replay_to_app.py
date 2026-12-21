"""
replay_to_app.py 시험. 실제 선수 데이터 없이 가짜 리플레이 엑셀을 만들어 돌린다.

  python3 scripts/test_replay_to_app.py      (app 폴더에서, openpyxl 필요)

만든 출력 폴더는 TEST_KEEP_OUT=<새 폴더>를 주면 <새 폴더>/<시험 이름>에 남는다. 이미 있는 경로는 거부하고 건드리지 않는다.
그 폴더로 앱 업로드 검사도 돌릴 수 있다:
  REAL_DATA_DIR=<새 폴더>/test_no_distance_values npx vitest run src/data/selectors.test.ts
"""
import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

from datetime import datetime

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


KEEP = os.environ.get("TEST_KEEP_OUT")


def setUpModule():
    # 남길 경로는 새 경로만 받는다. 이미 있으면 내용을 지우지 않고 시험을 멈춘다
    if KEEP and os.path.exists(KEEP):
        raise RuntimeError(f"TEST_KEEP_OUT 경로가 이미 있습니다. 새 경로를 주세요: {KEEP}")


def sha(path):
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


def run_raw(replays, out, extra=()):
    return subprocess.run([sys.executable, SCRIPT, "--replays", replays, "--out", out, *extra], capture_output=True, text=True)


class ReplayToApp(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.rep = os.path.join(self.tmp, "replays")
        os.makedirs(self.rep)

    def tearDown(self):
        out = os.path.join(self.tmp, "out")
        if KEEP and os.path.isdir(out):
            dest = os.path.join(KEEP, self._testMethodName)
            if not os.path.exists(dest):  # 새 경로에만 복사한다
                shutil.copytree(out, dest)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def games(self, with_distance, as_datetime=False):
        mv = [(rn, at, c) for rn in (1, 2, 3) for at, c in [(100, "f+4"), (700, "F+4"), (1300, "f+4"), (1900, "d+4")]]
        for gi in range(4):
            when = datetime(2026, 11, 20 + gi, 10, 0, 0) if as_datetime else f"2026-11-2{gi}T10:00:00"
            make_game(os.path.join(self.rep, f"g{gi}.xlsx"), when, mv, with_distance)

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

    def test_base_key(self):
        self.assertEqual(r2a.base_key("df+2,3"), "df2_3")
        self.assertEqual(r2a.base_key("f+4"), "f4")
        self.assertEqual(r2a.base_key("F+4"), "fh4")

    def test_same_direction(self):
        """감소는 두 절반 모두 1 미만일 때만. 1.0과 0.4는 같은 방향이 아니다"""
        self.assertFalse(r2a.same_direction(0.6, 1.0, 0.4))
        self.assertTrue(r2a.same_direction(0.6, 0.8, 0.4))
        self.assertFalse(r2a.same_direction(1.5, 1.0, 2.0))
        self.assertTrue(r2a.same_direction(1.5, 1.2, 2.0))
        self.assertFalse(r2a.same_direction(1.5, None, 2.0))


    def test_summary_path_conflicts_keep_files(self):
        """요약 경로가 입력·기존 파일과 겹치거나 출력 폴더가 입력 폴더면 아무것도 쓰지 않고 멈춘다"""
        self.games(with_distance=True)
        inp = os.path.join(self.rep, "g0.xlsx")
        before = sha(inp)
        out = os.path.join(self.tmp, "out")
        r = run_raw(self.rep, out, ["--summary", inp])
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(sha(inp), before)
        self.assertFalse(os.path.exists(out))
        r = run_raw(self.rep, out, ["--summary", os.path.join(out, "meta.json")])
        self.assertNotEqual(r.returncode, 0)
        self.assertFalse(os.path.exists(out))
        existing = os.path.join(self.tmp, "old.summary.json")
        open(existing, "w").write("keep")
        r = run_raw(self.rep, out, ["--summary", existing])
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(open(existing).read(), "keep")
        self.assertFalse(os.path.exists(out))
        r = run_raw(self.rep, self.rep)
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(sorted(os.listdir(self.rep)), ["g0.xlsx", "g1.xlsx", "g2.xlsx", "g3.xlsx"])

    def test_datetime_cells_in_summary(self):
        """경기 시각이 엑셀 날짜 셀이어도 요약이 JSON으로 쓰이고 ISO 문자열로 남는다"""
        self.games(with_distance=True, as_datetime=True)
        out = os.path.join(self.tmp, "out")
        run(self.rep, out)
        doc = json.load(open(out + ".summary.json", encoding="utf-8"))
        self.assertEqual(doc["input"]["first_game"], "2026-11-20T10:00:00")
        self.assertEqual(doc["input"]["files"], 4)
        self.assertEqual(len(doc["input"]["file_sha256"]), 4)
        self.assertEqual(doc["result"]["core_move_uses"], 4 * 12)

    def test_iso_normalizes_mixed_formats(self):
        """공백 형식과 T 형식이 섞여도 같은 형식이 되어 날짜순 정렬이 맞다"""
        a, b = r2a.iso("2026-11-25 15:25:28"), r2a.iso("2026-11-25T09:00:00")
        self.assertEqual(a, "2026-11-25T15:25:28")
        self.assertLess(b, a)
        self.assertEqual(r2a.iso(datetime(2026, 11, 25, 1, 2, 3)), "2026-11-25T01:02:03")

    def test_keys_do_not_depend_on_order(self):
        """기본 키가 겹치는 두 표기는 처리 순서를 바꿔도 같은 키를 받는다"""
        a = r2a.build_keys(["d/f+1", "d,f+1", "b+1"])
        b = r2a.build_keys(["b+1", "d,f+1", "d/f+1"])
        self.assertEqual(a, b)
        self.assertNotEqual(a["d/f+1"], a["d,f+1"])
        self.assertEqual(a["b+1"], "b1")
        for k in a.values():
            self.assertRegex(k, r"^[a-z0-9][a-z0-9_-]*$")


if __name__ == "__main__":
    unittest.main()
