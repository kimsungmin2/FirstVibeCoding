/**
 * 아르바이트 보상 판정용 시세지수 산출 엔진
 * (시세지수_구현스펙_v1.8.md 기반 레퍼런스 구현 — market_index.py의 JS 포팅)
 *
 * 범위:
 *   - 이 스크립트는 "지수 계산 엔진" 하나만 구현합니다 (스펙 4장 핵심 로직).
 *   - 실제 게임서버 로그(cmd 코드별 발행/소각 집계, 2장·3장의 제외 목록)는
 *     onIssue()/onBurn() 훅으로 그 결과값(금액)을 흘려 넣는다고 가정합니다.
 *     즉 "cmd 9003은 P에서 제외" 같은 판단은 이 훅을 호출하는 쪽(로그 파서)의 책임입니다.
 *   - R_TARGET은 스펙상 미확정이므로 상수로 박아두지 않고 IndexState 생성 시 주입합니다.
 *   - 6장의 테스트 케이스(6-S, 6-A, 6-B)를 그대로 구현해 자체 검증합니다.
 *     `node market_index.js` 로 실행하면 전체 테스트를 돌리고 PASS/FAIL을 출력합니다.
 *
 * 바꾸지 않는 것: 갱신 주기(2시간), trade_market_index 필드, 보상 테이블, 보상 판정 로직.
 */

'use strict';

// ---------------------------------------------------------------------------
// 1. 상수 정의 (스펙 1장)
// ---------------------------------------------------------------------------

const SOUL_SIDX = 30101004;
const BUCKET_SEC = 7200;                 // 버킷 하나 = 2시간
const BUCKET_OFFSET_SEC = 1800;          // 갱신 시각 HH:30 오프셋
const WINDOW_BUCKETS = 12;               // 완료 버킷 12개 = 24시간 창
const INDEX_MIN = 50;
const INDEX_MAX = 200;
const C_ABSOLUTE_FLOOR = 50_000_000;     // C_EXPECTED와 무관한 절대 하한
const C_EXPECTED_DEFAULT = 507_922_296;  // 24시간 기대 소각량 초기값 (4주 이동평균으로 자동 갱신)

// RANK_DIVISOR는 상수로 박지 않고 BUCKET_SEC에서 유도한다 (하드코딩 금지, 1장 경고)
const RANK_DIVISOR = Math.floor(604_800 / BUCKET_SEC); // 주(604,800초) ÷ 버킷길이 = 84

// C_EXPECTED 4주 이동평균 계산에 사용할 표본 개수 (보류였던 갱신은 애초에 이력에 안 쌓임)
const UPDATES_PER_WEEK = Math.floor((7 * 24 * 3600) / BUCKET_SEC); // 84
const C_EXPECTED_MOVING_AVG_WEEKS = 4;
const C_EXPECTED_MOVING_AVG_SAMPLES = UPDATES_PER_WEEK * C_EXPECTED_MOVING_AVG_WEEKS; // 336

// 보상 테이블 — 변경 없음 (스펙 4장). (임계값, RewardGroupIdx, 영혼석 비율) 오름차순.
const REWARD_TABLE = [
  [90, 1007, 0.60],
  [92, 1006, 0.50],
  [94, 1005, 0.40],
  [96, 1004, 0.30],
  [98, 1003, 0.20],
  [100, 1002, 0.10],
];
const DEFAULT_GROUP = [1001, 0.0]; // 지수 100 초과

function floorDiv(a, b) {
  return Math.floor(a / b);
}

/** 오프셋(HH:30)을 반영한 버킷 인덱스. floor(epoch/7200)만 쓰면 30분 어긋난다. */
function bucketIndex(t) {
  return floorDiv(t - BUCKET_OFFSET_SEC, BUCKET_SEC);
}

/** 사사오입. JS의 Math.round()는 .5를 항상 +Infinity 쪽으로 올리므로 양수에서는 결과가 같지만,
 *  스펙의 의도를 명시적으로 드러내기 위해 floor(raw + 0.5)로 구현한다. */
function roundHalfUp(raw) {
  return Math.floor(raw + 0.5);
}

/** 지수 → [RewardGroupIdx, 영혼석 비율]. 90 이하부터 확인해야 90<idx<=92 같은 밴드가 안 뭉개진다. */
function rewardGroup(index) {
  for (const [threshold, groupIdx, soulRatio] of REWARD_TABLE) {
    if (index <= threshold) return [groupIdx, soulRatio];
  }
  return DEFAULT_GROUP;
}

function groupDict(index) {
  const [groupIdx, soulRatio] = rewardGroup(index);
  return { reward_group: groupIdx, soul_ratio: soulRatio };
}

// ---------------------------------------------------------------------------
// 4. 지수 산출 — 순수 함수 (P/C가 이미 확정된 경우. 6-A 테스트가 이 함수를 직접 검증)
// ---------------------------------------------------------------------------

/**
 * 완료된 12버킷 합산치 P, C로 지수를 계산한다.
 * 임계값 비교는 정수 연산으로 한다 (부동소수 비교는 경계에서 흔들림).
 */
function evaluateIndex(
  P,
  C,
  rTarget,
  previousIndex,
  cExpected = C_EXPECTED_DEFAULT,
  cAbsoluteFloor = C_ABSOLUTE_FLOOR,
) {
  if (C * 100 < cExpected * 20 || C < cAbsoluteFloor) {
    // 갱신 보류 + 경보 (경보 발신은 호출측 책임)
    return { raw: null, index: previousIndex, held: true, ...groupDict(previousIndex) };
  }

  const raw = (100.0 * P) / (rTarget * C);
  const index = Math.max(INDEX_MIN, Math.min(INDEX_MAX, roundHalfUp(raw)));
  return { raw, index, held: false, ...groupDict(index) };
}

// ---------------------------------------------------------------------------
// 상태 저장 — 링 버퍼(완료 12버킷) + 진행 중 버킷 1개 (스펙 4장)
// ---------------------------------------------------------------------------

class Bucket {
  constructor(pSum = 0, cSum = 0) {
    this.p_sum = pSum;
    this.c_sum = cSum;
  }
}

class IndexState {
  constructor({
    rTarget,
    cExpected = C_EXPECTED_DEFAULT,
    cAbsoluteFloor = C_ABSOLUTE_FLOOR,
    previousIndex = 100, // 최초 기동 시 임시값. 실제로는 5장의 시드로 대체됨
  }) {
    this.r_target = rTarget;
    this.c_expected = cExpected;
    this.c_absolute_floor = cAbsoluteFloor;
    this.previous_index = previousIndex;

    this.closed = Array.from({ length: WINDOW_BUCKETS }, () => new Bucket());
    this.current = new Bucket();
    this.held = false;

    // C_EXPECTED 이동평균용 이력. 보류였던 갱신의 C는 여기 쌓지 않는다 (자기참조 방지, 1장).
    this.c_history = [];
  }

  // -- 집계 훅: 로그 파서가 P/C로 분류한 금액을 여기로 흘려 넣는다 --
  onIssue(amount) {
    this.current.p_sum += amount;
  }

  onBurn(amount) {
    this.current.c_sum += amount;
  }

  // -- 갱신 (매 짝수 시각 HH:30) --
  update(weeklyRankingTotal) {
    // 1. 진행 중 버킷을 닫는다. 랭킹 분할분은 "닫히는 버킷"에 넣는다 (새 빈 버킷 아님).
    //    나눗셈은 정수 내림, 잔차는 버린다.
    this.current.p_sum += floorDiv(weeklyRankingTotal, RANK_DIVISOR);
    this.closed.push(this.current);
    this.closed = this.closed.slice(-WINDOW_BUCKETS);
    this.current = new Bucket();

    // 2. 완료된 12개 버킷만 합산 (진행 중 버킷은 창에 넣지 않는다)
    const P = this.closed.reduce((acc, b) => acc + b.p_sum, 0);
    const C = this.closed.reduce((acc, b) => acc + b.c_sum, 0);

    // 3. 지수 계산
    const result = evaluateIndex(
      P, C, this.r_target, this.previous_index,
      this.c_expected, this.c_absolute_floor,
    );
    result.P = P;
    result.C = C;

    this.held = result.held;
    this.previous_index = result.index;
    if (!this.held) {
      this.c_history.push(C); // 보류 구간은 이동평균 산출에서 제외
    }

    return result;
  }

  // -- 서버 재시작 대비 영속화 --
  toDict() {
    return {
      r_target: this.r_target,
      c_expected: this.c_expected,
      c_absolute_floor: this.c_absolute_floor,
      previous_index: this.previous_index,
      closed: this.closed.map((b) => [b.p_sum, b.c_sum]),
      current: [this.current.p_sum, this.current.c_sum],
      c_history: this.c_history,
    };
  }

  static fromDict(data) {
    const state = new IndexState({
      rTarget: data.r_target,
      cExpected: data.c_expected,
      cAbsoluteFloor: data.c_absolute_floor,
      previousIndex: data.previous_index,
    });
    state.closed = data.closed.map(([p, c]) => new Bucket(p, c));
    state.current = new Bucket(...data.current);
    state.c_history = [...(data.c_history || [])];
    return state;
  }
}

// ---------------------------------------------------------------------------
// C_EXPECTED 자동 갱신 — 직전 4주 이동평균 (보류 구간은 애초에 c_history에 없음)
// ---------------------------------------------------------------------------

/** 직전 4주(최대 336개 표본) 이동평균. 절대 하한(C_ABSOLUTE_FLOOR)은 여기서 섞지 않는다 —
 *  그건 evaluateIndex의 별도 OR 조건으로 독립적으로 작동해야 자기참조를 막을 수 있다. */
function computeCExpected(cHistory) {
  if (!cHistory.length) return C_EXPECTED_DEFAULT;
  const recent = cHistory.slice(-C_EXPECTED_MOVING_AVG_SAMPLES);
  return Math.round(recent.reduce((a, b) => a + b, 0) / recent.length);
}

// ---------------------------------------------------------------------------
// 5. 초기화 시드
// ---------------------------------------------------------------------------

const FALLBACK_P_PER_BUCKET = 45_644_671; // 3,834,152,351 / 84
const FALLBACK_C_PER_BUCKET = 42_326_858; // 3,555,456,091 / 84

/** 폴백 균등 시드. 섀도 런이 불가능할 때만 최후 수단으로 사용 (권장하지 않음, 5장 참조). */
function seedFallback(state) {
  state.closed = Array.from(
    { length: WINDOW_BUCKETS },
    () => new Bucket(FALLBACK_P_PER_BUCKET, FALLBACK_C_PER_BUCKET),
  );
}

/** 정식 경로 — 섀도 런 마지막 24시간의 실측 버킷 12개를 그대로 승계. */
function seedFromShadowRun(state, last24hBuckets) {
  if (last24hBuckets.length !== WINDOW_BUCKETS) {
    throw new Error(`버킷 12개가 필요합니다 (받은 개수: ${last24hBuckets.length})`);
  }
  state.closed = [...last24hBuckets];
}

// ===========================================================================
// 6. 검증용 테스트 케이스
// ===========================================================================

function check(name, actual, expected, tol = null) {
  const ok = tol !== null ? Math.abs(actual - expected) <= tol : actual === expected;
  return { name, actual, expected, ok };
}

/** 6-S. 진행 중 버킷 회귀 테스트 (최우선). 필드 대입이 아니라 훅을 호출한다. */
function test6sProgressBucketRegression() {
  const state = new IndexState({ rTarget: 1.08 }); // 픽스처 고정
  state.closed = Array.from({ length: WINDOW_BUCKETS }, () => new Bucket());
  state.current = new Bucket();

  const weeklyRankingTotal = 584_100_000;
  let result = null;
  for (let i = 0; i < 12; i++) {
    state.onIssue(38_691_099); // 2시간분 실측 발행
    state.onBurn(42_326_858);  // 2시간분 실측 소각
    result = state.update(weeklyRankingTotal);
  }

  return [
    check('6-S P', result.P, 547_736_040),
    check('6-S C', result.C, 507_922_296),
    check('6-S raw', result.raw, 99.85, 0.01),
    check('6-S index', result.index, 100),
    check('6-S reward_group', result.reward_group, 1002),
  ];
}

/** 6-A. 산출 테스트 — R_TARGET=1.08 고정 픽스처. P/C는 완료 12버킷(24h) 합계로 직접 주입. */
function test6aIndexDerivation() {
  const R_TARGET = 1.08;
  const checks = [];

  function run(tag, P, C, expectedIndex, expectedGroup, prevIndex = 100, expectedRaw = null) {
    const r = evaluateIndex(P, C, R_TARGET, prevIndex);
    checks.push(check(`6-A ${tag} index`, r.index, expectedIndex));
    checks.push(check(`6-A ${tag} group`, r.reward_group, expectedGroup));
    if (expectedRaw !== null) {
      checks.push(check(`6-A ${tag} raw`, r.raw, expectedRaw, 0.01));
    }
  }

  run('A1 기본 산출', 547_736_052, 507_922_296, 100, 1002, 100, 99.85);
  run('A2 발행 과잉', 700_000_000, 507_922_296, 128, 1001, 100, 127.61);
  run('A3 상한 클램프', 1_200_000_000, 507_922_296, 200, 1001, 100, 218.76);
  run('A4 하한 클램프', 200_000_000, 507_922_296, 50, 1007, 100, 36.46);

  // A5: C 하한 방어 — 기대치의 17.7%. 직전값을 그대로 유지해야 한다.
  const r5 = evaluateIndex(200_000_000, 90_000_000, R_TARGET, 77);
  checks.push(check('6-A A5 held', r5.held, true));
  checks.push(check('6-A A5 index==previous', r5.index, 77));

  // A6/A7: 등호 경계. 임계값 = 507,922,296 * 0.20 = 101,584,459.2
  const r6 = evaluateIndex(200_000_000, 101_584_459, R_TARGET, 77);
  checks.push(check('6-A A6 보류함', r6.held, true));

  const r7 = evaluateIndex(200_000_000, 101_584_460, R_TARGET, 77);
  checks.push(check('6-A A7 보류 안 함', r7.held, false));
  checks.push(check('6-A A7 raw', r7.raw, 182.30, 0.01));
  checks.push(check('6-A A7 index', r7.index, 182));
  checks.push(check('6-A A7 group', r7.reward_group, 1001));

  return checks;
}

/** 6-B. 정수화·조회 테스트 — raw를 직접 주입해 사사오입과 테이블 조회만 검증한다. */
function test6bRoundingAndLookup() {
  const cases = [
    ['B1', 100.40, 100, 1002],
    ['B2', 98.40, 98, 1003],
    ['B3', 90.40, 90, 1007],
    ['B4', 100.50, 101, 1001], // 사사오입 검증 — 은행가 반올림이면 100 → 1002
    ['B5', 90.50, 91, 1006],   // 사사오입 검증 — 은행가 반올림이면 90 → 1007
    ['B6', 99.50, 100, 1002],
    ['B7', 100.00, 100, 1002],
    ['B8', 100.01, 100, 1002],
  ];
  const checks = [];
  for (const [tag, raw, expectedRounded, expectedGroup] of cases) {
    const rounded = roundHalfUp(raw);
    const [groupIdx] = rewardGroup(rounded);
    checks.push(check(`6-B ${tag} round`, rounded, expectedRounded));
    checks.push(check(`6-B ${tag} group`, groupIdx, expectedGroup));
  }
  return checks;
}

function runAllTests() {
  const groups = [
    ['6-S 진행 중 버킷 회귀', test6sProgressBucketRegression],
    ['6-A 산출', test6aIndexDerivation],
    ['6-B 정수화·조회', test6bRoundingAndLookup],
  ];

  let allOk = true;
  for (const [groupName, fn] of groups) {
    console.log(`\n=== ${groupName} ===`);
    for (const c of fn()) {
      const status = c.ok ? 'PASS' : 'FAIL';
      if (!c.ok) allOk = false;
      console.log(`  [${status}] ${c.name}: actual=${c.actual} expected=${c.expected}`);
    }
  }

  console.log('\n' + (allOk ? '전체 통과' : '실패 있음'));
  return allOk;
}

module.exports = {
  SOUL_SIDX,
  BUCKET_SEC,
  BUCKET_OFFSET_SEC,
  WINDOW_BUCKETS,
  INDEX_MIN,
  INDEX_MAX,
  C_ABSOLUTE_FLOOR,
  C_EXPECTED_DEFAULT,
  RANK_DIVISOR,
  UPDATES_PER_WEEK,
  C_EXPECTED_MOVING_AVG_WEEKS,
  C_EXPECTED_MOVING_AVG_SAMPLES,
  REWARD_TABLE,
  DEFAULT_GROUP,
  bucketIndex,
  roundHalfUp,
  rewardGroup,
  evaluateIndex,
  Bucket,
  IndexState,
  computeCExpected,
  FALLBACK_P_PER_BUCKET,
  FALLBACK_C_PER_BUCKET,
  seedFallback,
  seedFromShadowRun,
  runAllTests,
};

if (require.main === module) {
  const ok = runAllTests();
  process.exit(ok ? 0 : 1);
}
