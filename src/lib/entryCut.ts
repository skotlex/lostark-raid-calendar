/**
 * 레이드 입장 조건 — 최소 전투력.
 *
 * **템레벨 조건은 게임에서 없어졌다**(2026-12-30 확인). 표의 `minLevel`이 모두 `null`이라
 * 아래 템레벨 판정은 언제나 지나간다. 조건이 되살아나면 표에 값만 넣으면 된다.
 * 값은 보상 표(raidRewards.ts)에 있고, 여기에는 견주는 규칙만 둔다.
 *
 * 표와 파일을 가른 이유는 자동완성(NameInput)이 브라우저에서 이 규칙을 쓰기 때문이다.
 * 한 파일이면 보상 표가 번들에 딸려 간다. 그래서 `server-only`도 아니다.
 *
 * **모르는 값은 지나간다.** 컷을 모르는 레이드와 스펙을 못 받아온 캐릭터를 미달로 치면
 * 멀쩡한 이름과 레이드가 조용히 사라진다(CLAUDE.md 3.4).
 */

export interface EntryCut {
  /** 입장 템레벨. 조건이 없거나 모르면 null */
  minLevel: number | null;
  /** 최소 전투력. 모르면 null */
  minCombatPower: number | null;
}

export interface EntrySpec {
  itemLevel: number | null;
  combatPower: number | null;
}

function below(value: number | null, min: number | null): boolean {
  return min !== null && value !== null && value < min;
}

export function belowLevelCut(cut: EntryCut, spec: EntrySpec): boolean {
  return below(spec.itemLevel, cut.minLevel);
}

export function belowPowerCut(cut: EntryCut, spec: EntrySpec): boolean {
  return below(spec.combatPower, cut.minCombatPower);
}

/** 게임이 입장에서 막지 않는가. 후보를 고르는 두 곳(자동완성·빈 골드 자리)이 쓴다. */
export function canEnter(cut: EntryCut, spec: EntrySpec): boolean {
  return !belowLevelCut(cut, spec) && !belowPowerCut(cut, spec);
}
