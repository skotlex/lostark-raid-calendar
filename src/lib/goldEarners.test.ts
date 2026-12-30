import { describe, expect, it } from "vitest";

import { type GoldCandidate, goldKinds } from "./goldEarners";

function roster(size: number, picked: number | null): GoldCandidate[] {
  return Array.from({ length: size }, (_, i) => ({
    id: `c${i}`,
    itemLevel: 1800 - i,
    combatPower: 8000 - i,
    goldEarner: picked === null ? null : i < picked,
  }));
}

describe("골드를 받는 방식", () => {
  it("여섯이 차면 일곱째부터 귀속이다", () => {
    const kinds = goldKinds(roster(8, null));
    expect(kinds.get("c5")).toBe("full");
    expect(kinds.get("c6")).toBe("bound");
  });

  it("자동은 템레벨이 아니라 전투력으로 고른다", () => {
    const list = roster(8, null);
    list[0].combatPower = 1000; // 템레벨은 가장 높다
    list[1].combatPower = null;
    const kinds = goldKinds(list);
    expect(kinds.get("c0")).toBe("bound");
    expect(kinds.get("c1")).toBe("bound");
    expect(kinds.get("c7")).toBe("full");
  });

  it("여섯을 못 채워 지정했으면 나머지는 못 받는다", () => {
    const kinds = goldKinds(roster(8, 4));
    expect(kinds.get("c3")).toBe("full");
    expect(kinds.get("c4")).toBe("none");
  });
});
