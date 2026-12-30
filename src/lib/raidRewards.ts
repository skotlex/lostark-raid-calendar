/**
 * 레이드 보상 표 — 클리어 골드와 더보기 비용.
 *
 * **로아 OpenAPI에는 없다.** 레이드 목록도 난이도도 안 주는 곳이라(CLAUDE.md 3.3-1)
 * 보상은 더더욱 없다. 그래서 손으로 들고 있는다.
 *
 * 값은 **2부 공식 안내의 "엔드 콘텐츠 입장 조건 및 골드 보상 조정" 표**(2026-12-23,
 * 업데이트 공지 13623에서 이어지는 페이지)다. 주석의 `20,000(6,400)`은 그 표의
 * 1관문 골드(더보기)다. 확인하지 못한 난이도는 아예 두지 않는다. 다른 사이트의 표를
 * 옮겨 두면 어느 값이 실제로 확인된 것인지 알 수 없다.
 *
 * 표에 없으면 화면이 `-`를 찍는다. **모르는 값을 채워 넣지 않는다.** 합계가 조용히
 * 틀어져 "이번 주에 얼마 벌었나"를 잘못 알려주는 편이 빈칸보다 나쁘다.
 *
 * 난이도에 따라 골드의 일부가 **캐릭터 귀속**으로 들어온다(세르카 하드 파티는 42,000 중
 * 31,500). 합계(`clearGold`)와 그중 귀속(`boundGold`)을 함께 둔다. 동료 모드는 전부
 * 귀속이라 칸을 따로 두지 않고 `goldFor`가 가른다.
 *
 * **노말은 동료 모드(혼자)에만 있다.** 파티로는 갈 수 없어 프리셋(raids.ts)에는 없지만,
 * 미정 칸에 혼자 도는 레이드로 적을 수 있으므로 값은 들고 있는다. 하드·마스터는 동료와
 * 파티의 합계·컷이 같아 한 줄이면 된다. 갈리는 것은 귀속 비율뿐이다.
 *
 * 관문별로 나눠 두지 않고 **레이드 단위 합계만** 둔다. 편성표가 슬롯(레이드) 단위라
 * 관문을 따로 셀 근거가 화면 어디에도 없다.
 */

import type { EntryCut } from "./entryCut";

export interface RaidReward {
  /** 레이드를 다 밀었을 때 받는 골드 합계 */
  clearGold: number;
  /** 그중 캐릭터 귀속으로 들어오는 몫. **파티 모드** 기준이다(`goldFor`) */
  boundGold: number;
  /** 더보기를 다 켰을 때 나가는 골드 합계. 양수로 둔다 */
  moreCost: number;
  /** 입장 템레벨. **게임에서 없어져 모두 null이다**(entryCut.ts) */
  minLevel: number | null;
  /** 입장 최소 전투력. 확인하지 못했으면 null */
  minCombatPower: number | null;
}

/**
 * 2부에서 골드가 사라진 레이드.
 *
 * **표에서 지우지 않고 0으로 둔다.** 지우면 "모르는 레이드"가 되어 화면이 `-`를 찍는데,
 * 이건 값을 아는 것이다. 바뀐 뒤의 입장 조건은 공지에 없어 비워 둔다.
 */
const NO_GOLD: RaidReward = {
  clearGold: 0,
  boundGold: 0,
  moreCost: 0,
  minLevel: null,
  minCombatPower: null,
};

const REWARDS: Record<string, Record<string, RaidReward>> = {
  벨가르딘: {
    // 16,000(5,120) + 24,000(7,680)
    노말: { clearGold: 40000, boundGold: 40000, moreCost: 12800, minLevel: null, minCombatPower: 2000 },
    // 20,000(6,400) + 30,000(9,600)
    하드: { clearGold: 50000, boundGold: 25000, moreCost: 16000, minLevel: null, minCombatPower: 3400 },
    // 24,800(7,940) + 37,200(11,900)
    마스터: { clearGold: 62000, boundGold: 15500, moreCost: 19840, minLevel: null, minCombatPower: 5700 },
    // 30,000(9,600) + 45,000(14,400)
    나이트메어: { clearGold: 75000, boundGold: 0, moreCost: 24000, minLevel: null, minCombatPower: 8800 },
  },
  세르카: {
    // 13,500(4,320) + 16,500(5,280)
    노말: { clearGold: 30000, boundGold: 30000, moreCost: 9600, minLevel: null, minCombatPower: 1250 },
    // 16,500(5,280) + 25,500(8,160)
    하드: { clearGold: 42000, boundGold: 31500, moreCost: 13440, minLevel: null, minCombatPower: 2650 },
    // 20,000(6,400) + 30,000(9,600)
    마스터: { clearGold: 50000, boundGold: 25000, moreCost: 16000, minLevel: null, minCombatPower: 4400 },
    // 25,600(8,190) + 38,400(12,290)
    나이트메어: { clearGold: 64000, boundGold: 16000, moreCost: 20480, minLevel: null, minCombatPower: 6900 },
  },
  // 나이트메어가 없다
  "지평의 성당": {
    // 13,500(4,320) + 16,500(5,280)
    노말: { clearGold: 30000, boundGold: 30000, moreCost: 9600, minLevel: null, minCombatPower: 1000 },
    // 16,000(5,120) + 24,000(7,680)
    하드: { clearGold: 40000, boundGold: 40000, moreCost: 12800, minLevel: null, minCombatPower: 2350 },
    // 20,000(6,400) + 30,000(9,600)
    마스터: { clearGold: 50000, boundGold: 50000, moreCost: 16000, minLevel: null, minCombatPower: 3900 },
  },
  "종막:최후의 날": { 노말: NO_GOLD, 하드: NO_GOLD },
};

/**
 * 레이드 이름은 자유 입력이라 표에 없는 것이 정상이다.
 *
 * 없으면 null이고, 화면은 골드 자리를 `-`로 둔다. 모르는 값을 0으로 적으면 합계가
 * 조용히 틀어져 "이번 주에 얼마 벌었나"를 잘못 알려준다.
 */
export function raidReward(
  raidName: string,
  difficulty: string | null | undefined,
): RaidReward | null {
  const byDifficulty = REWARDS[raidName.trim()];
  if (!byDifficulty) return null;

  const key = difficulty?.trim();
  if (!key) return null;
  return byDifficulty[key] ?? null;
}

/** 표에 값이 있는 레이드인지. 요일표에서 이름을 고를 때 참고용으로 쓴다. */
export function hasReward(raidName: string): boolean {
  return Boolean(REWARDS[raidName.trim()]);
}

/** 이 캐릭터가 골드를 어떻게 받는가(goldEarners.ts). */
export type GoldKind = "full" | "bound" | "none";

export interface GoldShare {
  /** 귀속까지 합친 골드. 보상 표에 없으면 null */
  total: number | null;
  /** 그중 캐릭터 귀속 */
  bound: number;
}

/**
 * 이 캐릭터가 이 레이드에서 받을 골드. 주간 한도는 따지지 않는다(homeworkOrder.ts).
 *
 * `solo`는 동료 모드로 도는가이다. 미정 슬롯의 기본값이고, 사람이 파티로 바꿔 두면
 * false다(`Assignment.partyMode`). 동료 모드는 난이도와 상관없이 전부 귀속이다. **나이트메어만 예외다** — 동료 모드에 없는 난이도라 미정에
 * 적혀 있어도 파티로 간 것이다.
 */
export function goldFor(
  raidName: string,
  difficulty: string | null | undefined,
  kind: GoldKind,
  solo: boolean,
): GoldShare {
  if (kind === "none") return { total: 0, bound: 0 };

  const reward = raidReward(raidName, difficulty);
  if (!reward) return { total: null, bound: 0 };

  const allBound = kind === "bound" || (solo && difficulty?.trim() !== "나이트메어");
  return { total: reward.clearGold, bound: allBound ? reward.clearGold : reward.boundGold };
}

/**
 * 동료냐 파티냐로 이 캐릭터의 골드가 갈리는가.
 *
 * 갈리지 않으면 고르는 버튼을 내걸지 않는다. 지평의 성당·노말은 파티로 가도 전부
 * 귀속이고, 나이트메어는 동료 모드가 없으며, 골드 획득 캐릭터가 아니면 어느 쪽이든 같다.
 * 눌러도 숫자가 그대로인 버튼은 고장으로 읽힌다.
 */
export function modeMatters(
  raidName: string,
  difficulty: string | null | undefined,
  kind: GoldKind,
): boolean {
  return (
    goldFor(raidName, difficulty, kind, true).bound !==
    goldFor(raidName, difficulty, kind, false).bound
  );
}

/**
 * 입장 조건. 지금은 최소 전투력뿐이고 템레벨은 언제나 `null`이다. 표에 없으면 두 칸 모두 `null`이다.
 *
 * 보상 표에 얹혀 있는 이유는 출처가 같기 때문이다. 로아 API가 레이드도 난이도도 주지
 * 않으니(CLAUDE.md 3.3-1) 입장 조건도 손으로 들고 있는 수밖에 없고, 난이도마다 하나씩
 * 붙는 값이라 같은 표의 칸으로 두는 편이 짧다.
 *
 * 모르는 레이드에 0이나 추정치를 채우지 않는다. `null`이면 견주는 쪽(entryCut.ts)이
 * 그냥 지나간다. 틀린 컷으로 멀쩡한 편성에 경고를 붙이는 것이 침묵보다 나쁘다.
 */
export function raidEntryCut(raidName: string, difficulty: string | null | undefined): EntryCut {
  const reward = raidReward(raidName, difficulty);
  return {
    minLevel: reward?.minLevel ?? null,
    minCombatPower: reward?.minCombatPower ?? null,
  };
}
