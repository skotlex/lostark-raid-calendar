import { describe, expect, it } from "vitest";

import { type GoldCandidate, goldKinds } from "./goldEarners";

function roster(size: number, picked: number | null): GoldCandidate[] {
  return Array.from({ length: size }, (_, i) => ({
    id: `c${i}`,
    itemLevel: 1800 - i,
    goldEarner: picked === null ? null : i < picked,
  }));
}

describe("골드를 받는 방식", () => {
  it("여섯이 차면 일곱째부터 귀속이다", () => {
    const kinds = goldKinds(roster(8, null));
    expect(kinds.get("c5")).toBe("full");
    expect(kinds.get("c6")).toBe("bound");
  });

  it("여섯을 못 채워 지정했으면 나머지는 못 받는다", () => {
    const kinds = goldKinds(roster(8, 4));
    expect(kinds.get("c3")).toBe("full");
    expect(kinds.get("c4")).toBe("none");
  });
});
