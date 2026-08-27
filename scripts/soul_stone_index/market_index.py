"""
아르바이트 보상 판정용 시세지수 산출 엔진
(시세지수_구현스펙_v1.8.md 기반 레퍼런스 구현)

범위:
  - 이 스크립트는 "지수 계산 엔진" 하나만 구현합니다 (스펙 4장 핵심 로직).
  - 실제 게임서버 로그(cmd 코드별 발행/소각 집계, 2장·3장의 제외 목록)는
    onIssue()/onBurn() 훅으로 그 결과값(금액)을 흘려 넣는다고 가정합니다.
    즉 "cmd 9003은 P에서 제외" 같은 판단은 이 훅을 호출하는 쪽(로그 파서)의 책임입니다.
  - R_TARGET은 스펙상 미확정이므로 상수로 박아두지 않고 IndexState 생성 시 주입합니다.
  - 6장의 테스트 케이스(6-S, 6-A, 6-B)를 그대로 구현해 자체 검증합니다.
    `python market_index.py` 로 실행하면 전체 테스트를 돌리고 PASS/FAIL을 출력합니다.

바꾸지 않는 것: 갱신 주기(2시간), trade_market_index 필드, 보상 테이블, 보상 판정 로직.
"""

from dataclasses import dataclass, field
from typing import Optional, List, Dict, Any
import math

# ---------------------------------------------------------------------------
# 1. 상수 정의 (스펙 1장)
# ---------------------------------------------------------------------------

SOUL_SIDX = 30101004
BUCKET_SEC = 7200                  # 버킷 하나 = 2시간
BUCKET_OFFSET_SEC = 1800           # 갱신 시각 HH:30 오프셋
WINDOW_BUCKETS = 12                # 완료 버킷 12개 = 24시간 창
INDEX_MIN = 50
INDEX_MAX = 200
C_ABSOLUTE_FLOOR = 50_000_000      # C_EXPECTED와 무관한 절대 하한
C_EXPECTED_DEFAULT = 507_922_296   # 24시간 기대 소각량 초기값 (4주 이동평균으로 자동 갱신)

# RANK_DIVISOR는 상수로 박지 않고 BUCKET_SEC에서 유도한다 (하드코딩 금지, 1장 경고)
RANK_DIVISOR = 604_800 // BUCKET_SEC  # 주(604,800초) ÷ 버킷길이 = 84

# C_EXPECTED 4주 이동평균 계산에 사용할 표본 개수 (보류였던 갱신은 애초에 이력에 안 쌓임)
UPDATES_PER_WEEK = (7 * 24 * 3600) // BUCKET_SEC   # 84
C_EXPECTED_MOVING_AVG_WEEKS = 4
C_EXPECTED_MOVING_AVG_SAMPLES = UPDATES_PER_WEEK * C_EXPECTED_MOVING_AVG_WEEKS  # 336

# 보상 테이블 — 변경 없음 (스펙 4장). (임계값, RewardGroupIdx, 영혼석 비율) 오름차순.
REWARD_TABLE = [
    (90, 1007, 0.60),
    (92, 1006, 0.50),
    (94, 1005, 0.40),
    (96, 1004, 0.30),
    (98, 1003, 0.20),
    (100, 1002, 0.10),
]
DEFAULT_GROUP = (1001, 0.0)  # 지수 100 초과


def bucket_index(t: int) -> int:
    """오프셋(HH:30)을 반영한 버킷 인덱스. floor(epoch/7200)만 쓰면 30분 어긋난다."""
    return (t - BUCKET_OFFSET_SEC) // BUCKET_SEC


def round_half_up(raw: float) -> int:
    """사사오입. Python 기본 round()는 은행가 반올림이라 그룹 경계에서 결과가 갈리므로 쓰지 않는다."""
    return math.floor(raw + 0.5)


def reward_group(index: int):
    """지수 → (RewardGroupIdx, 영혼석 비율). 90 이하부터 확인해야 90<idx<=92 같은 밴드가 안 뭉개진다."""
    for threshold, group_idx, soul_ratio in REWARD_TABLE:
        if index <= threshold:
            return group_idx, soul_ratio
    return DEFAULT_GROUP


def _group_dict(index: int) -> Dict[str, Any]:
    group_idx, soul_ratio = reward_group(index)
    return {"reward_group": group_idx, "soul_ratio": soul_ratio}


# ---------------------------------------------------------------------------
# 4. 지수 산출 — 순수 함수 (P/C가 이미 확정된 경우. 6-A 테스트가 이 함수를 직접 검증)
# ---------------------------------------------------------------------------

def evaluate_index(
    P: int,
    C: int,
    r_target: float,
    previous_index: int,
    c_expected: int = C_EXPECTED_DEFAULT,
    c_absolute_floor: int = C_ABSOLUTE_FLOOR,
) -> Dict[str, Any]:
    """
    완료된 12버킷 합산치 P, C로 지수를 계산한다.
    임계값 비교는 정수 연산으로 한다 (부동소수 비교는 경계에서 흔들림).
    """
    if (C * 100 < c_expected * 20) or (C < c_absolute_floor):
        # 갱신 보류 + 경보 (경보 발신은 호출측 책임)
        return {"raw": None, "index": previous_index, "held": True, **_group_dict(previous_index)}

    raw = 100.0 * P / (r_target * C)
    index = max(INDEX_MIN, min(INDEX_MAX, round_half_up(raw)))
    return {"raw": raw, "index": index, "held": False, **_group_dict(index)}


# ---------------------------------------------------------------------------
# 상태 저장 — 링 버퍼(완료 12버킷) + 진행 중 버킷 1개 (스펙 4장)
# ---------------------------------------------------------------------------

@dataclass
class Bucket:
    p_sum: int = 0
    c_sum: int = 0


@dataclass
class IndexState:
    r_target: float
    c_expected: int = C_EXPECTED_DEFAULT
    c_absolute_floor: int = C_ABSOLUTE_FLOOR
    previous_index: int = 100  # 최초 기동 시 임시값. 실제로는 5장의 시드로 대체됨

    closed: List[Bucket] = field(default_factory=lambda: [Bucket() for _ in range(WINDOW_BUCKETS)])
    current: Bucket = field(default_factory=Bucket)
    held: bool = False

    # C_EXPECTED 이동평균용 이력. 보류였던 갱신의 C는 여기 쌓지 않는다 (자기참조 방지, 1장).
    c_history: List[int] = field(default_factory=list)

    # -- 집계 훅: 로그 파서가 P/C로 분류한 금액을 여기로 흘려 넣는다 --
    def on_issue(self, amount: int) -> None:
        self.current.p_sum += amount

    def on_burn(self, amount: int) -> None:
        self.current.c_sum += amount

    # -- 갱신 (매 짝수 시각 HH:30) --
    def update(self, weekly_ranking_total: int) -> Dict[str, Any]:
        # 1. 진행 중 버킷을 닫는다. 랭킹 분할분은 "닫히는 버킷"에 넣는다 (새 빈 버킷 아님).
        #    나눗셈은 정수 내림, 잔차는 버린다.
        self.current.p_sum += weekly_ranking_total // RANK_DIVISOR
        self.closed.append(self.current)
        self.closed = self.closed[-WINDOW_BUCKETS:]
        self.current = Bucket()

        # 2. 완료된 12개 버킷만 합산 (진행 중 버킷은 창에 넣지 않는다)
        P = sum(b.p_sum for b in self.closed)
        C = sum(b.c_sum for b in self.closed)

        # 3. 지수 계산
        result = evaluate_index(
            P, C, self.r_target, self.previous_index,
            c_expected=self.c_expected, c_absolute_floor=self.c_absolute_floor,
        )
        result["P"], result["C"] = P, C

        self.held = result["held"]
        self.previous_index = result["index"]
        if not self.held:
            self.c_history.append(C)  # 보류 구간은 이동평균 산출에서 제외

        return result

    # -- 서버 재시작 대비 영속화 --
    def to_dict(self) -> Dict[str, Any]:
        return {
            "r_target": self.r_target,
            "c_expected": self.c_expected,
            "c_absolute_floor": self.c_absolute_floor,
            "previous_index": self.previous_index,
            "closed": [(b.p_sum, b.c_sum) for b in self.closed],
            "current": (self.current.p_sum, self.current.c_sum),
            "c_history": self.c_history,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "IndexState":
        state = cls(
            r_target=data["r_target"],
            c_expected=data["c_expected"],
            c_absolute_floor=data["c_absolute_floor"],
            previous_index=data["previous_index"],
            closed=[Bucket(p, c) for p, c in data["closed"]],
            current=Bucket(*data["current"]),
            c_history=list(data.get("c_history", [])),
        )
        return state


# ---------------------------------------------------------------------------
# C_EXPECTED 자동 갱신 — 직전 4주 이동평균 (보류 구간은 애초에 c_history에 없음)
# ---------------------------------------------------------------------------

def compute_c_expected(c_history: List[int]) -> int:
    """직전 4주(최대 336개 표본) 이동평균. 절대 하한(C_ABSOLUTE_FLOOR)은 여기서 섞지 않는다 —
    그건 evaluate_index의 별도 OR 조건으로 독립적으로 작동해야 자기참조를 막을 수 있다."""
    if not c_history:
        return C_EXPECTED_DEFAULT
    recent = c_history[-C_EXPECTED_MOVING_AVG_SAMPLES:]
    return round(sum(recent) / len(recent))


# ---------------------------------------------------------------------------
# 5. 초기화 시드
# ---------------------------------------------------------------------------

FALLBACK_P_PER_BUCKET = 45_644_671   # 3,834,152,351 / 84
FALLBACK_C_PER_BUCKET = 42_326_858   # 3,555,456,091 / 84


def seed_fallback(state: IndexState) -> None:
    """폴백 균등 시드. 섀도 런이 불가능할 때만 최후 수단으로 사용 (권장하지 않음, 5장 참조)."""
    state.closed = [Bucket(FALLBACK_P_PER_BUCKET, FALLBACK_C_PER_BUCKET) for _ in range(WINDOW_BUCKETS)]


def seed_from_shadow_run(state: IndexState, last_24h_buckets: List[Bucket]) -> None:
    """정식 경로 — 섀도 런 마지막 24시간의 실측 버킷 12개를 그대로 승계."""
    if len(last_24h_buckets) != WINDOW_BUCKETS:
        raise ValueError(f"버킷 12개가 필요합니다 (받은 개수: {len(last_24h_buckets)})")
    state.closed = list(last_24h_buckets)


# ===========================================================================
# 6. 검증용 테스트 케이스
# ===========================================================================

def _check(name: str, actual, expected, tol: Optional[float] = None) -> Dict[str, Any]:
    if tol is not None:
        ok = abs(actual - expected) <= tol
    else:
        ok = actual == expected
    return {"name": name, "actual": actual, "expected": expected, "ok": ok}


def test_6s_progress_bucket_regression() -> List[Dict[str, Any]]:
    """6-S. 진행 중 버킷 회귀 테스트 (최우선). 필드 대입이 아니라 훅을 호출한다."""
    state = IndexState(r_target=1.08)  # 픽스처 고정
    state.closed = [Bucket() for _ in range(WINDOW_BUCKETS)]
    state.current = Bucket()

    weekly_ranking_total = 584_100_000
    result = None
    for _ in range(12):
        state.on_issue(38_691_099)   # 2시간분 실측 발행
        state.on_burn(42_326_858)    # 2시간분 실측 소각
        result = state.update(weekly_ranking_total)

    checks = [
        _check("6-S P", result["P"], 547_736_040),
        _check("6-S C", result["C"], 507_922_296),
        _check("6-S raw", result["raw"], 99.85, tol=0.01),
        _check("6-S index", result["index"], 100),
        _check("6-S reward_group", result["reward_group"], 1002),
    ]
    return checks


def test_6a_index_derivation() -> List[Dict[str, Any]]:
    """6-A. 산출 테스트 — R_TARGET=1.08 고정 픽스처. P/C는 완료 12버킷(24h) 합계로 직접 주입."""
    R_TARGET = 1.08
    checks = []

    def run(tag, P, C, expected_index, expected_group, prev_index=100, expected_raw=None):
        r = evaluate_index(P, C, R_TARGET, previous_index=prev_index)
        checks.append(_check(f"6-A {tag} index", r["index"], expected_index))
        checks.append(_check(f"6-A {tag} group", r["reward_group"], expected_group))
        if expected_raw is not None:
            checks.append(_check(f"6-A {tag} raw", r["raw"], expected_raw, tol=0.01))

    run("A1 기본 산출", 547_736_052, 507_922_296, 100, 1002, expected_raw=99.85)
    run("A2 발행 과잉", 700_000_000, 507_922_296, 128, 1001, expected_raw=127.61)
    run("A3 상한 클램프", 1_200_000_000, 507_922_296, 200, 1001, expected_raw=218.76)
    run("A4 하한 클램프", 200_000_000, 507_922_296, 50, 1007, expected_raw=36.46)

    # A5: C 하한 방어 — 기대치의 17.7%. 직전값을 그대로 유지해야 한다.
    r5 = evaluate_index(200_000_000, 90_000_000, R_TARGET, previous_index=77)
    checks.append(_check("6-A A5 held", r5["held"], True))
    checks.append(_check("6-A A5 index==previous", r5["index"], 77))

    # A6/A7: 등호 경계. 임계값 = 507,922,296 * 0.20 = 101,584,459.2
    r6 = evaluate_index(200_000_000, 101_584_459, R_TARGET, previous_index=77)
    checks.append(_check("6-A A6 보류함", r6["held"], True))

    r7 = evaluate_index(200_000_000, 101_584_460, R_TARGET, previous_index=77)
    checks.append(_check("6-A A7 보류 안 함", r7["held"], False))
    checks.append(_check("6-A A7 raw", r7["raw"], 182.30, tol=0.01))
    checks.append(_check("6-A A7 index", r7["index"], 182))
    checks.append(_check("6-A A7 group", r7["reward_group"], 1001))

    return checks


def test_6b_rounding_and_lookup() -> List[Dict[str, Any]]:
    """6-B. 정수화·조회 테스트 — raw를 직접 주입해 사사오입과 테이블 조회만 검증한다."""
    cases = [
        ("B1", 100.40, 100, 1002),
        ("B2", 98.40, 98, 1003),
        ("B3", 90.40, 90, 1007),
        ("B4", 100.50, 101, 1001),  # 사사오입 검증 — 은행가 반올림이면 100 → 1002
        ("B5", 90.50, 91, 1006),    # 사사오입 검증 — 은행가 반올림이면 90 → 1007
        ("B6", 99.50, 100, 1002),
        ("B7", 100.00, 100, 1002),
        ("B8", 100.01, 100, 1002),
    ]
    checks = []
    for tag, raw, expected_rounded, expected_group in cases:
        rounded = round_half_up(raw)
        group_idx, _ = reward_group(rounded)
        checks.append(_check(f"6-B {tag} round", rounded, expected_rounded))
        checks.append(_check(f"6-B {tag} group", group_idx, expected_group))
    return checks


def run_all_tests() -> bool:
    groups = [
        ("6-S 진행 중 버킷 회귀", test_6s_progress_bucket_regression),
        ("6-A 산출", test_6a_index_derivation),
        ("6-B 정수화·조회", test_6b_rounding_and_lookup),
    ]

    all_ok = True
    for group_name, fn in groups:
        print(f"\n=== {group_name} ===")
        for c in fn():
            status = "PASS" if c["ok"] else "FAIL"
            if not c["ok"]:
                all_ok = False
            print(f"  [{status}] {c['name']}: actual={c['actual']} expected={c['expected']}")

    print("\n" + ("전체 통과" if all_ok else "실패 있음"))
    return all_ok


if __name__ == "__main__":
    import sys
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # Windows 콘솔 cp949 환경에서 한글 깨짐 방지
    except AttributeError:
        pass
    ok = run_all_tests()
    sys.exit(0 if ok else 1)
