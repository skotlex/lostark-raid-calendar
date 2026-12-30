import { describe, expect, it } from "vitest";

import { belowLevelCut, belowPowerCut, canEnter } from "./entryCut";
import { goldFor, modeMatters, raidEntryCut, raidReward } from "./raidRewards";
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

describe("귀속 골드", () => {
  it("파티는 난이도마다 귀속 몫이 다르다", () => {
    expect(goldFor("벨가르딘", "나이트메어", "full", false)).toEqual({ total: 75000, bound: 0 });
    expect(goldFor("세르카", "하드", "full", false)).toEqual({ total: 42000, bound: 31500 });
  });

  it("지정하지 않은 캐릭터와 혼자 도는 칸은 전부 귀속이다", () => {
    expect(goldFor("벨가르딘", "마스터", "bound", false)).toEqual({ total: 62000, bound: 62000 });
    expect(goldFor("벨가르딘", "마스터", "full", true)).toEqual({ total: 62000, bound: 62000 });
    // 동료 모드에 없는 난이도다
    expect(goldFor("벨가르딘", "나이트메어", "full", true).bound).toBe(0);
  });

  it("못 받는 캐릭터는 0이고 모르는 레이드는 null이다", () => {
    expect(goldFor("벨가르딘", "마스터", "none", false)).toEqual({ total: 0, bound: 0 });
    expect(goldFor("없는 레이드", "하드", "full", false).total).toBeNull();
  });

  it("동료/파티는 골드가 갈리는 레이드에서만 고른다", () => {
    expect(modeMatters("벨가르딘", "하드", "full")).toBe(true);
    expect(modeMatters("세르카", "마스터", "full")).toBe(true);
    // 파티로 가도 전부 귀속이다
    expect(modeMatters("지평의 성당", "마스터", "full")).toBe(false);
    expect(modeMatters("벨가르딘", "노말", "full")).toBe(false);
    // 동료 모드가 없다
    expect(modeMatters("벨가르딘", "나이트메어", "full")).toBe(false);
    // 골드 획득 캐릭터가 아니면 어느 쪽이든 같다
    expect(modeMatters("벨가르딘", "하드", "bound")).toBe(false);
    expect(modeMatters("벨가르딘", "하드", "none")).toBe(false);
    expect(modeMatters("없는 레이드", "하드", "full")).toBe(false);
  });

  it("귀속은 합계를 넘지 않는다", () => {
    for (const raid of RAID_PRESETS) {
      for (const difficulty of raid.difficulties) {
        const { total, bound } = goldFor(raid.name, difficulty, "full", false);
        expect(bound).toBeLessThanOrEqual(total ?? 0);
      }
    }
  });
});

describe("입장 컷", () => {
  const cut = raidEntryCut("세르카", "마스터");

  it("템레벨은 보지 않는다", () => {
    for (const raid of RAID_PRESETS) {
      for (const difficulty of raid.difficulties) {
        expect(raidEntryCut(raid.name, difficulty).minLevel).toBeNull();
      }
    }
    expect(canEnter(cut, { itemLevel: 1, combatPower: 4400 })).toBe(true);
  });

  it("전투력이 모자라면 못 들어간다", () => {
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
