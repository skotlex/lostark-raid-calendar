import { describe, expect, it } from "vitest";

import { belowLevelCut, belowPowerCut, canEnter } from "./entryCut";
import { raidEntryCut, raidReward } from "./raidRewards";
import { RAID_PRESETS } from "./raids";

describe("레이드 보상 표", () => {
  it("고를 수 있는 레이드·난이도에는 모두 골드와 컷이 있다", () => {
    for (const raid of RAID_PRESETS) {
      for (const difficulty of raid.difficulties) {
        const reward = raidReward(raid.name, difficulty);
        expect(reward?.clearGold, `${raid.name} ${difficulty}`).toBeGreaterThan(0);
        expect(reward?.minCombatPower, `${raid.name} ${difficulty}`).toBeGreaterThan(0);
      }
    }
  });

  it("종막은 모르는 것이 아니라 0이다", () => {
    expect(raidReward("종막:최후의 날", "하드")?.clearGold).toBe(0);
    expect(raidReward("없는 레이드", "하드")).toBeNull();
  });
});

describe("입장 컷", () => {
  const cut = raidEntryCut("세르카", "마스터");

  it("템레벨이 맞아도 전투력이 모자라면 못 들어간다", () => {
    const spec = { itemLevel: 1740, combatPower: 4000 };
    expect(belowLevelCut(cut, spec)).toBe(false);
    expect(belowPowerCut(cut, spec)).toBe(true);
    expect(canEnter(cut, spec)).toBe(false);
  });

  it("컷과 같으면 들어간다", () => {
    expect(canEnter(cut, { itemLevel: 1740, combatPower: 4400 })).toBe(true);
  });

  it("모르는 값은 지나간다", () => {
    expect(canEnter(cut, { itemLevel: null, combatPower: null })).toBe(true);
    expect(canEnter(raidEntryCut("없는 레이드", null), { itemLevel: 1, combatPower: 1 })).toBe(true);
  });
});
