"""
리플레이 추출 파일(Irony 엑셀)을 앱 분석 데이터 JSON 8개로 바꾼다.

- 입력: 한 선수의 리플레이 엑셀 폴더(경기 1개 = 파일 1개, 시트 videos·move_detect·rounds·positions·
  attack_starts·inputs). 엔지니어가 보낸 형식 그대로다.
- 출력: meta.json 외 7개. 관리자 화면(데이터 올리기)으로 올린다. 실제 선수 데이터라 저장소에 커밋하지 않는다.
- 분석하는 선수는 한 명이다. 나머지 선수는 players.json에 data_note(예: "리플레이 9경기 · 데이터 부족")만 넣는다.

실행 (openpyxl 필요):
  python3 scripts/replay_to_app.py --replays <폴더> --out <출력 폴더> --frames <주축기술_1차후보.xlsx>

계산 기준
- 주축 기술: 파일의 move_detect 행. 연계 후속타("1,2 후속 2" 등)는 따로 세지 않는다.
- 상황 노출 시간: inputs 시트의 mid_round 프레임(60fps). 기술 사용은 그 프레임의 상황으로 센다.
- lift = (이 상황에서 쓴 비율) / (이 상황이 차지한 시간 비율). 90% 구간은 Wilson 구간으로 계산한다.
- 표본 적음: 기대 횟수(전체 사용 × 시간 비율) < 10.
- 믿을 만한 차이(highlight): 표본 적음이 아니고, 구간이 1을 포함하지 않고, lift ≥ 1.2 또는 ≤ 0.8이며,
  날짜순 앞 절반·뒤 절반 경기에서 방향이 같을 때.
- 벽은 리플레이에 벽 위치가 없어 제공하지 않는다. 상대 행동(막힌 뒤·맞은 뒤)은 추정 정의라 이번에는 뺀다.
"""
import argparse
import glob
import hashlib
import io
import json
import math
import os
import random
import subprocess
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

import openpyxl

FPS = 60
PREV_WIN = 120  # 직전 자기 기술: 2초 안
NEXT_WIN = 120  # 다음 기술: 2초 안
REPEAT_WIN = 300  # 반복: 5초 안
Z90 = 1.645

KST = timezone(timedelta(hours=9))

# 앱에 보이는 선수 목록. 분석하지 않는 선수는 data_note로 사유를 보여 준다
PLAYERS = [
    dict(player_key="knee", name="무릎", character_key="bryan", character_name="브라이언", note="리플레이 9경기 · 데이터 부족"),
    dict(player_key="lowhigh", name="로하이", character_key="bryan", character_name="브라이언", note=None),
    dict(player_key="mulgold", name="물골드", character_key="fahkumram", character_name="파쿰람", note="리플레이 18경기(상대 5명) · 데이터 부족"),
    dict(player_key="rangchu", name="랑추", character_key="fahkumram", character_name="파쿰람", note="리플레이 1경기 · 데이터 부족"),
    dict(player_key="arslan_ash", name="ARSLAN ASH", character_key="zafina", character_name="자피나", note="최근 자피나 리플레이 없음 · 데이터 부족"),
]
TARGET = "lowhigh"

# 같은 기술로 묶는 커맨드 (파일의 주축 기술표: "u4 or uf4").
# 표기는 앱의 커맨드 그림이 대체 입력으로 읽는 " / " 구분을 쓴다
MERGE = {"uf+4": "u+4"}
COMMAND_LABEL = {"u+4": "u+4 / uf+4"}

LEVEL = {"상": "상단", "중": "중단", "하": "하단"}

FILE_NAMES = ["meta.json", "players.json", "videos.json", "clips.json", "moves.json", "usage.json", "patterns.json", "situational.json"]

_KEYS: dict = {}  # 커맨드 → 키. build_keys가 채운다


def base_key(cmd: str) -> str:
    """커맨드 표기만으로 정하는 기본 키. 대문자 방향(누르고 있기)은 'h'를 붙인다 (f+4 → f4, F+4 → fh4)"""
    out = []
    for ch in cmd.replace(" ", ""):
        if ch.isalpha() and ch.isupper():
            out.append(ch.lower() + "h")
        elif ch == "+":
            continue
        elif ch in ",/":
            out.append("_")
        elif ch.isascii() and (ch.isalnum() or ch in "_-"):
            out.append(ch.lower())
        else:
            out.append("-")
    k = "".join(out).strip("_-") or "move"
    return k[:50]


def build_keys(commands) -> dict:
    """커맨드 → 키. 기본 키가 겹치는 커맨드는 모두 표기의 해시를 붙인다.
    처리 순서와 상관없이 같은 표기는 늘 같은 키를 받는다 (메모가 키로 기술에 붙기 때문)"""
    groups = defaultdict(set)
    for c in set(commands):
        groups[base_key(c)].add(c)
    keys = {}
    for b, cs in groups.items():
        for c in cs:
            keys[c] = b if len(cs) == 1 else f"{b}-{hashlib.sha1(c.encode()).hexdigest()[:6]}"
    return keys


def key_of(cmd: str) -> str:
    return _KEYS[cmd]


def iso(v):
    """엑셀 날짜 셀(datetime)과 문자열을 모두 같은 ISO 형식으로 맞춘다.
    파일마다 "2026-11-25 15:25:28"과 "2026-11-26T18:24:52"가 섞여 있어, 맞추지 않으면 날짜순 정렬이 틀어진다"""
    if v is None:
        return None
    if isinstance(v, datetime):
        return v.isoformat()
    try:
        return datetime.fromisoformat(str(v).strip()).isoformat()
    except ValueError:
        return str(v)


def check_paths(replays, out, summary, inputs, frames, overwrite_summary):
    """변환 전에 경로 충돌을 막는다. 문제가 있으면 아무 파일도 쓰지 않고 멈춘다"""
    rp = os.path.realpath
    out_r, rep_r, sum_r = rp(out), rp(replays), rp(summary)
    if out_r == rep_r:
        raise SystemExit("출력 폴더가 리플레이 폴더와 같습니다. 다른 폴더를 주세요.")
    protected = {rp(f) for f in inputs} | ({rp(frames)} if frames else set())
    outputs = {rp(os.path.join(out, n)) for n in FILE_NAMES}
    if outputs & protected:
        raise SystemExit("출력 파일이 입력 파일과 겹칩니다.")
    if sum_r in protected or sum_r in outputs:
        raise SystemExit(f"요약 경로가 입력이나 출력 파일과 겹칩니다: {summary}")
    if os.path.dirname(sum_r) == out_r:
        raise SystemExit("요약 파일은 업로드 폴더(출력 폴더) 밖에 둡니다.")
    if os.path.exists(summary) and not overwrite_summary:
        raise SystemExit(f"요약 파일이 이미 있습니다: {summary} (덮어쓰려면 --overwrite-summary)")


def same_direction(lift, la, lb):
    """앞·뒤 절반 경기의 배수가 전체와 같은 방향인지. 증가는 둘 다 1 초과, 감소는 둘 다 1 미만일 때만 인정한다"""
    if la is None or lb is None or lift == 1:
        return False
    if lift > 1:
        return la > 1 and lb > 1
    return la < 1 and lb < 1


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def git_revision():
    """스크립트가 있는 저장소의 커밋. 커밋 안 된 변경이 있으면 '-dirty'를 붙인다"""
    here = os.path.dirname(os.path.abspath(__file__))
    try:
        rev = subprocess.run(["git", "rev-parse", "HEAD"], cwd=here, capture_output=True, text=True, check=True).stdout.strip()
        dirty = subprocess.run(["git", "status", "--porcelain", "--", "."], cwd=here, capture_output=True, text=True).stdout.strip()
        return rev + ("-dirty" if dirty else "")
    except (OSError, subprocess.CalledProcessError):
        return None


def load(f):
    """파일을 한 번 읽어 그 바이트로 해시와 파싱을 함께 한다 (요약의 해시가 실제로 처리한 내용을 가리키게)"""
    with open(f, "rb") as fh:
        raw = fh.read()
    digest = hashlib.sha256(raw).hexdigest()
    wb = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True)

    def rows(name):
        it = wb[name].iter_rows(values_only=True)
        h = next(it)
        return [dict(zip(h, r)) for r in it]

    out = {n: rows(n) for n in ["videos", "move_detect", "rounds", "positions", "inputs"]}
    out["mapping"] = rows("primary_component_mapping") if "primary_component_mapping" in wb.sheetnames else []
    out["sha256"] = digest
    return out


def wilson(k, n, z=Z90):
    if n == 0:
        return 0.0, 1.0
    p = k / n
    den = 1 + z * z / n
    c = p + z * z / (2 * n)
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return max(0.0, (c - h) / den), min(1.0, (c + h) / den)


def frame_table(path):
    """주축 기술 1차 후보표에서 브라이언 프레임 값을 읽는다 (커맨드 → 값)"""
    if not path:
        return {}
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    out = {}
    for r in wb["브라이언"].iter_rows(values_only=True):
        if not isinstance(r[0], int) or not r[2]:
            continue
        cmd = str(r[2]).split(" (")[0].strip()
        out[cmd] = dict(name=None if r[3] in (None, "—") else r[3], level=LEVEL.get(r[4]), startup=r[5], block=r[6], hit=r[7], ch=None if r[8] in (None, "—") else r[8])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--replays", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--frames", default=None)
    ap.add_argument("--version", default="0.1-replay", help="데이터 버전. 다시 변환해 올릴 때는 새 값을 준다 (같은 버전은 업로드가 거부된다)")
    ap.add_argument("--summary", default=None, help="변환 요약 JSON 경로 (기본: <출력 폴더>.summary.json)")
    ap.add_argument("--overwrite-summary", action="store_true", help="이미 있는 요약 파일을 덮어쓴다")
    a = ap.parse_args()

    inputs = sorted(glob.glob(os.path.join(a.replays, "*.xlsx")))
    summary_path = a.summary or os.path.normpath(a.out) + ".summary.json"
    check_paths(a.replays, a.out, summary_path, inputs, a.frames, a.overwrite_summary)

    games = []
    for f in inputs:
        g = load(f)
        games.append((iso(g["videos"][0]["game_result_time_kst"]) or "", g))
    games.sort(key=lambda x: x[0])
    ng = len(games)
    half = ng // 2
    processed_hashes = sorted(g["sha256"] for _, g in games)

    # 키는 모든 커맨드를 모은 뒤 표기만으로 정한다
    all_cmds = set()
    for _, g in games:
        for r in g["move_detect"]:
            mid = str(r["move_id"])
            if "후속" not in mid:
                all_cmds.add(MERGE.get(mid, mid))
    _KEYS.clear()
    _KEYS.update(build_keys(all_cmds))

    names = {}  # 커맨드 → 기술 이름 (파일 기술표)
    frames, events, rounds_total = [], [], 0
    uses = []  # (game, round, row, move, elapsed_sec)
    for gi, (_, g) in enumerate(games):
        v = g["videos"][0]
        me_slot = v["target_irony_slot"]
        me, op = ("p1", "p2") if me_slot == "1P" else ("p2", "p1")
        op_slot = "2P" if me_slot == "1P" else "1P"
        for m in g["mapping"]:
            seq = str(m.get("구성 동작 순서") or "")
            note = str(m.get("비고") or "")
            nm = note.split("·")[0].strip()
            if seq and "→" not in seq and nm:
                names.setdefault(MERGE.get(seq, seq), nm)
        pos = {r["irony_row"]: r["ground_xy_game_units"] for r in g["positions"]}
        wins, mw, ow = {}, 0, 0
        for r in sorted(g["rounds"], key=lambda r: r["round"]):
            wins[r["round"]] = (mw, ow)
            if r["irony_winner_slot"] == me_slot:
                mw += 1
            elif r["irony_winner_slot"] == op_slot:
                ow += 1
        rounds_total += len(g["rounds"])
        md = defaultdict(list)
        for r in g["move_detect"]:
            mid = str(r["move_id"])
            if "후속" in mid:
                continue
            md[r["irony_row"]].append(MERGE.get(mid, mid))
        inp = g["inputs"]
        last_move, last_row, cur_round, first_mid, start_hp = None, -(10**9), None, None, None
        for i, r in enumerate(inp):
            rn = r["round"]
            if rn != cur_round:
                cur_round, last_move, last_row, first_mid = rn, None, -(10**9), None
                start_hp = (r[f"{me}_hp"] or 1, r[f"{op}_hp"] or 1)
            if r["match_phase"] != "mid_round":
                continue
            if first_mid is None:
                first_mid = i
            fl = r["frames_left_in_round"]
            el = (i - first_mid) / FPS
            hm, ho = r[f"{me}_hp"], r[f"{op}_hp"]
            hd = None
            if hm is not None and ho is not None:
                d = 100 * hm / start_hp[0] - 100 * ho / start_hp[1]
                hd = "behind" if d <= -30 else "ahead" if d >= 30 else "even"
            mw_, ow_ = wins.get(rn, (0, 0))
            st = {
                "g": gi,
                "timer": None if fl is None else ("le10" if fl <= 600 else "s11_30" if fl <= 1800 else "s31_60"),
                "hp_diff": hd,
                "round_score": "match_point" if (mw_ == 2 or ow_ == 2) else "losing" if mw_ < ow_ else "winning" if mw_ > ow_ else "tied",
                "round_phase": "start10" if el < 10 else "mid" if el < 30 else "late",
                "dist": pos.get(r["irony_row"]),
                "prev_self_move": f"after_{key_of(last_move)}" if last_move and r["irony_row"] - last_row <= PREV_WIN else None,
            }
            frames.append(st)
            for m in md.get(r["irony_row"], []):
                events.append((gi, m, st))
                uses.append((gi, rn, r["irony_row"], m, el))
            for m in md.get(r["irony_row"], []):
                last_move, last_row = m, r["irony_row"]

    # 거리: 위치 값이 있는 프레임으로 3등분. 위치 값이 하나도 없으면 거리만 제공하지 않는다
    ds = sorted(f["dist"] for f in frames if f["dist"] is not None)
    has_distance = len(ds) >= 3
    q1, q2 = (ds[len(ds) // 3], ds[2 * len(ds) // 3]) if has_distance else (None, None)
    for f in frames:
        d = f["dist"]
        f["distance"] = None if (d is None or not has_distance) else ("close" if d < q1 else "mid" if d < q2 else "far")

    counts = Counter(m for _, m, _ in events)
    moves_sorted = [m for m, _ in counts.most_common()]
    ft = frame_table(a.frames)

    # ── moves.json
    moves = []
    for m in moves_sorted:
        f = ft.get(m) or ft.get("1,2,4" if m == "1" else "", {})
        f = f if m != "1" else {}  # "1"은 1,2,4의 첫 타와 단독 잽을 함께 센 값이라 1,2,4 프레임을 붙이지 않는다
        moves.append(dict(
            player_key=TARGET, move_key=key_of(m), command=COMMAND_LABEL.get(m, m), name=names.get(m) or f.get("name"),
            is_main=True, hit_level=f.get("level"),
            startup=f"i{f['startup']}" if f.get("startup") else None, on_block=f.get("block"), on_hit=f.get("hit"), on_counter=f.get("ch"),
            frame_source="주축 기술 1차 후보표(2026-11-13)" if f else None,
        ))

    # ── usage.json: 라운드당 사용, 경기 단위 부트스트랩 90% 구간
    per_game = defaultdict(Counter)
    game_rounds = [len(g["rounds"]) for _, g in games]
    for gi, m, _ in events:
        per_game[gi][m] += 1
    rng = random.Random(0)
    usage = []
    for m in moves_sorted:
        boots = []
        for _ in range(1000):
            idx = [rng.randrange(ng) for _ in range(ng)]
            c = sum(per_game[i][m] for i in idx)
            rr = sum(game_rounds[i] for i in idx)
            boots.append(c / rr)
        boots.sort()
        usage.append(dict(player_key=TARGET, move_key=key_of(m), per_round=round(counts[m] / rounds_total, 3),
                          ci90=[round(boots[50], 3), round(boots[949], 3)], count=counts[m], low_sample=counts[m] < 10))

    # ── patterns.json
    by_round = defaultdict(list)
    for u in uses:
        by_round[(u[0], u[1])].append(u)
    bins = [(0, 10, "0~10초"), (10, 20, "10~20초"), (20, 30, "20~30초"), (30, 40, "30~40초"), (40, 50, "40~50초"), (50, 1e9, "50초~")]
    tb, rep, nxt = defaultdict(Counter), Counter(), defaultdict(Counter)
    for lst in by_round.values():
        lst.sort(key=lambda u: u[2])
        for i, u in enumerate(lst):
            m = u[3]
            for lo, hi, lab in bins:
                if lo <= u[4] < hi:
                    tb[m][lab] += 1
            later = lst[i + 1:]
            if any(w[3] == m and w[2] - u[2] <= REPEAT_WIN for w in later):
                rep[m] += 1
            if later and later[0][2] - u[2] <= NEXT_WIN:
                nxt[m][later[0][3]] += 1
    patterns = []
    for m in moves_sorted:
        n = counts[m]
        patterns.append(dict(
            player_key=TARGET, move_key=key_of(m),
            timing_bins=[dict(label=lab, share=round(tb[m][lab] / n, 3)) for _, _, lab in bins],
            repeat_rate=round(rep[m] / n, 3), repeat_count=rep[m],
            next_moves=[dict(command=COMMAND_LABEL.get(c, c), share=round(k / n, 3)) for c, k in nxt[m].most_common(3)],
        ))

    # ── situational.json
    dims_fixed = {
        "timer": [("le10", "10초 이하"), ("s11_30", "11~30초"), ("s31_60", "31~60초")],
        "hp_diff": [("behind", "열세"), ("even", "비슷"), ("ahead", "우세")],
        "round_score": [("match_point", "매치 포인트"), ("losing", "지는 중"), ("tied", "동점"), ("winning", "이기는 중")],
        "round_phase": [("start10", "시작 10초"), ("mid", "중반"), ("late", "후반")],
        "distance": [("close", "붙어 있음"), ("mid", "중거리"), ("far", "원거리")],
    }
    subset = {"prev_self_move"}

    def calc(dim, part):
        sel = (lambda gi: True) if part == "all" else (lambda gi: gi < half) if part == "A" else (lambda gi: gi >= half)
        F = [f for f in frames if sel(f["g"]) and (dim in subset or f[dim] is not None)]
        E = [(m, s) for gi, m, s in events if sel(gi) and (dim in subset or s[dim] is not None)]
        tot = len(F)
        exp = Counter(f[dim] for f in F if f[dim] is not None)
        n_by = Counter(m for m, _ in E)
        k_by = Counter((m, s[dim]) for m, s in E if s[dim] is not None)
        return tot, exp, n_by, k_by

    rows = []
    for dim in ["timer", "hp_diff", "round_score", "round_phase", "prev_self_move"] + (["distance"] if has_distance else []):
        tot, exp, n_by, k_by = calc(dim, "all")
        totA, expA, nA, kA = calc(dim, "A")
        totB, expB, nB, kB = calc(dim, "B")
        for b, eb in exp.items():
            e = eb / tot
            for m in moves_sorted:
                N, k = n_by[m], k_by[(m, b)]
                if N == 0:
                    continue
                lift = (k / N) / e
                lo, hi = wilson(k, N)
                low = N * e < 10
                step = lift >= 1.2 or lift <= 0.8
                sig = lo / e > 1 or hi / e < 1

                def half_lift(nh, kh, exph, toth):
                    if nh[m] == 0 or exph.get(b, 0) == 0:
                        return None
                    return (kh[(m, b)] / nh[m]) / (exph[b] / toth)

                la, lb = half_lift(nA, kA, expA, totA), half_lift(nB, kB, expB, totB)
                stable = same_direction(lift, la, lb)
                rows.append(dict(
                    player_key=TARGET, move_key=key_of(m), dimension=dim, bucket=b,
                    per_min=round(k / (eb / FPS / 60), 3), lift=round(lift, 3), lift_ci=[round(lo / e, 3), round(hi / e, 3)],
                    highlight=bool(not low and sig and step and stable), n=k, low_sample=bool(low),
                ))

    labels = {d: dict(v) for d, v in dims_fixed.items()}
    dim_names = {"timer": "남은 시간", "hp_diff": "체력 차이", "round_score": "라운드 스코어", "round_phase": "라운드 안 시점"}
    summary = []
    # 요약 문장: 더 자주 쓰는 상황을 먼저, lift가 큰 순서로 세 개
    picks = sorted((r for r in rows if r["highlight"] and r["dimension"] in dim_names), key=lambda r: (r["lift"] < 1, -abs(math.log(max(r["lift"], 0.01)))))[:3]
    for r in picks:
        m = next(m for m in moves_sorted if key_of(m) == r["move_key"])
        summary.append(dict(player_key=TARGET, move_key=r["move_key"], dimension=r["dimension"], bucket=r["bucket"],
                            text=f"{dim_names[r['dimension']]} {labels[r['dimension']][r['bucket']]}일 때 {COMMAND_LABEL.get(m, m)} 사용이 평소의 {r['lift']:.1f}배"))

    # ── meta.json
    def fixed(k):
        return [dict(key=x, label=y) for x, y in dims_fixed[k]]

    dimensions = [
        dict(key="timer", name="남은 시간", order=1, bucket_source="fixed", buckets=fixed("timer")),
        dict(key="hp_diff", name="체력 차이", order=2, bucket_source="fixed", buckets=fixed("hp_diff")),
        dict(key="round_score", name="라운드 스코어", order=3, bucket_source="fixed", buckets=fixed("round_score")),
        dict(key="round_phase", name="라운드 안 시점", order=4, bucket_source="fixed", buckets=fixed("round_phase")),
        dict(key="prev_self_move", name="직전 자기 기술", order=5, bucket_source="per_player",
             buckets_by_player={TARGET: [dict(key=f"after_{key_of(m)}", label=f"{COMMAND_LABEL.get(m, m)} 뒤") for m in moves_sorted]}),
        dict(key="distance", name="거리", order=6, bucket_source="fixed", buckets=fixed("distance")),
        dict(key="wall", name="벽", order=7, bucket_source="fixed", buckets=[dict(key="near", label="벽 가까이"), dict(key="center", label="중앙")]),
        dict(key="prev_opponent_action", name="상대 행동", order=8, bucket_source="fixed", buckets=[dict(key="after_blocked", label="막힌 뒤"), dict(key="after_hit", label="맞은 뒤")]),
    ]
    meta = dict(
        schema_version=1, data_version=a.version, generated_at=datetime.now(KST).replace(microsecond=0).isoformat(),
        is_sample=False, notice=f"엔지니어 확인 전 · 로하이 리플레이 {ng}경기에서 직접 계산한 값입니다",
        time_base="source", self=dict(player_name="ULSAN", character_key="dragunov", character_name="드라구노프"),
        totals=dict(videos=0, matches=ng, rounds=rounds_total),
        features=dict(timer=True, hp_diff=True, round_score=True, round_phase=True, prev_self_move=True, distance=has_distance, wall=False, prev_opponent_action=False),
        dimensions=dimensions,
        display=dict(lift_steps=dict(hot2=1.5, hot1=1.2, cold1=0.8, cold2=0.5), repeat_window_label="5초"),
    )
    players = []
    for i, p in enumerate(PLAYERS, 1):
        t = p["player_key"] == TARGET
        players.append(dict(player_key=p["player_key"], name=p["name"], character_key=p["character_key"], character_name=p["character_name"],
                            order=i, videos=0, matches=ng if t else 0, rounds=rounds_total if t else 0, data_note=p["note"]))

    os.makedirs(a.out, exist_ok=True)
    files = {
        "meta.json": meta, "players.json": dict(players=players), "videos.json": dict(videos=[]), "clips.json": dict(clips=[]),
        "moves.json": dict(moves=moves), "usage.json": dict(usage=usage), "patterns.json": dict(patterns=patterns),
        "situational.json": dict(rows=rows, summary=summary),
    }
    out_hash = {}
    for n, body in files.items():
        p = os.path.join(a.out, n)
        with open(p, "w", encoding="utf-8") as fh:
            json.dump(body, fh, ensure_ascii=False, indent=1)
        out_hash[n] = sha256_file(p)
    hl = sum(r["highlight"] for r in rows)
    low = sum(r["low_sample"] for r in rows)

    # 변환 요약: 어떤 코드·입력·설정으로 만들었는지. 업로드 폴더와 섞이지 않게 옆에 둔다 (원자료 내용은 넣지 않는다)
    summary_doc = dict(
        script=dict(path="app/scripts/replay_to_app.py", git_revision=git_revision(), sha256=sha256_file(__file__)),
        # 해시는 실제로 읽어 집계한 바이트에서 낸 값이다 (변환 뒤에 다시 열거하지 않는다)
        input=dict(files=ng, combined_sha256=hashlib.sha256("".join(processed_hashes).encode()).hexdigest(), file_sha256=processed_hashes,
                   first_game=games[0][0] if games else None, last_game=games[-1][0] if games else None,
                   frames_table_sha256=sha256_file(a.frames) if a.frames else None),
        settings=dict(data_version=a.version, target=TARGET, fps=FPS, prev_window_frames=PREV_WIN, next_window_frames=NEXT_WIN,
                      repeat_window_frames=REPEAT_WIN, ci_z=Z90, bootstrap=1000, bootstrap_seed=0, hp_band_pct=30,
                      distance_cut=[round(q1, 1), round(q2, 1)] if has_distance else None),
        result=dict(matches=ng, rounds=rounds_total, core_move_uses=sum(counts.values()), moves=len(moves),
                    situational_rows=len(rows), low_sample_rows=low, highlight_rows=hl, features=meta["features"]),
        output_sha256=out_hash,
    )
    with open(summary_path, "w" if a.overwrite_summary else "x", encoding="utf-8") as fh:
        json.dump(summary_doc, fh, ensure_ascii=False, indent=1)
    dist = f"{q1:.1f}/{q2:.1f}" if has_distance else "없음"
    print(f"경기 {ng} · 라운드 {rounds_total} · 주축 기술 {sum(counts.values())}회 · 기술 {len(moves)}개 · 상황 칸 {len(rows)}(표본 적음 {low}, 믿을 만한 차이 {hl}) · 거리 구분 {dist}")
    print(f"변환 요약: {summary_path}")


if __name__ == "__main__":
    main()
