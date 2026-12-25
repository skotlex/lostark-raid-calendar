import { describe, expect, it } from "vitest";

import { getSynergies, missingSynergy, partySynergies, resolveRole } from "./synergy";

/** 만개는 실제 응답에서 옮긴 이름이고, 회귀는 각인 이름만 넣은 가짜 목록이다. */
const 만개_NODES = ["저물어 가는 달", "만개", "해의 축복", "오누이", "낙인 강화"];
const 회귀_NODES = ["회귀", "다른 패시브"];

describe("resolveRole", () => {
  it("직업 각인이 패시브 목록보다 앞선다", () => {
    expect(resolveRole("도화가", 회귀_NODES, "만개")).toBe("SUPPORT");
    expect(resolveRole("도화가", 만개_NODES, "회귀")).toBe("DPS");
  });

  it("역할이 갈리는 네 직업을 각인으로 판정한다", () => {
    expect(resolveRole("바드", [], "절실한 구원")).toBe("SUPPORT");
    expect(resolveRole("바드", [], "진실된 용맹")).toBe("DPS");
    expect(resolveRole("발키리", [], "해방자")).toBe("SUPPORT");
    expect(resolveRole("발키리", [], "빛의 기사")).toBe("DPS");
    expect(resolveRole("홀리나이트", [], "축복의 오라")).toBe("SUPPORT");
    expect(resolveRole("홀리나이트", [], "심판자")).toBe("DPS");
  });

  it("각인을 모르면 습득한 패시브에서 찾는다", () => {
    expect(resolveRole("도화가", 만개_NODES)).toBe("SUPPORT");
    expect(resolveRole("도화가", 회귀_NODES, "알 수 없는 각인")).toBe("DPS");
  });

  it("패시브에서도 못 찾으면 클래스 기본값이다 (서폿이 딜러로 떨어지지 않는다)", () => {
    // 2부에서 진화 노드가 없어졌다. 없다는 것을 딜 세팅으로 읽으면 안 된다.
    expect(resolveRole("바드", ["모르는 패시브"])).toBe("SUPPORT");
    expect(resolveRole("바드", [])).toBe("SUPPORT");
    expect(resolveRole(null, [])).toBe("DPS");
  });

  it("역할이 갈리지 않는 직업은 노드·각인과 무관하게 클래스로 정한다", () => {
    expect(resolveRole("버서커", 만개_NODES, "만개")).toBe("DPS");
    expect(resolveRole("소서리스", [])).toBe("DPS");
    expect(resolveRole("트레이서", [], "셀레스티얼 보우")).toBe("DPS");
  });
});

describe("역할에 따른 시너지", () => {
  it("딜 세팅 서폿 직업은 서폿 버프를 주지 않는다", () => {
    expect(getSynergies("바드", "DPS")).toHaveLength(0);
    expect(getSynergies("바드", "SUPPORT")).toHaveLength(1);
  });

  it("역할을 넘기지 않으면 클래스 기본값을 쓴다", () => {
    expect(getSynergies("바드")).toHaveLength(1);
  });
});

describe("partySynergies", () => {
  it("파티에 들어온 시너지를 종합하고 겹치면 센다", () => {
    const result = partySynergies([
      { className: "데빌헌터", role: "DPS" }, // 치적
      { className: "건슬링어", role: "DPS" }, // 치적
      { className: "버서커", role: "DPS" }, // 받피증
      { className: "바드", role: "SUPPORT" }, // 서폿
    ]);
    expect(result.map((s) => [s.kind, s.count])).toEqual([
      ["받피증", 1],
      ["치적", 2],
      ["서폿", 1],
    ]);
  });

  it("딜 바드가 낀 파티는 서폿 시너지가 없다", () => {
    const result = partySynergies([{ className: "바드", role: "DPS" }]);
    expect(result).toHaveLength(0);
  });

  it("어느 직업이 주는지 함께 알려준다", () => {
    const result = partySynergies([
      { className: "데빌헌터", role: "DPS" }, // 치적
      { className: "건슬링어", role: "DPS" }, // 치적
      // 같은 직업에 같은 각인(둘 다 없음)이라 이름도 수도 늘지 않는다.
      { className: "건슬링어", role: "DPS" },
    ]);
    const crit = result.find((s) => s.kind === "치적");
    expect(crit?.sources).toEqual(["데빌헌터", "건슬링어"]);
    expect(crit?.count).toBe(2);
  });

  it("워로드는 파티 전체 받피증과 백헤드를 따로 준다", () => {
    const result = partySynergies([{ className: "워로드", role: "DPS" }]);
    expect(result.map((s) => `${s.kind} ${s.value}`)).toEqual(["받피증 5%", "방깍 12%", "백헤드 2%"]);
  });
});

describe("트라이포드 시너지", () => {
  it("찍은 트라이포드가 클래스 표를 이긴다", () => {
    // 딜 발키리는 클래스 표에 딜 시너지가 없다. 트라이포드에서만 나온다.
    expect(getSynergies("발키리", "DPS", [{ kind: "치피증", value: "8%" }])).toEqual([
      { kind: "치피증", label: "치피증 8%", value: "8%" },
    ]);
  });

  it("스킬을 받아본 적 없으면(null) 클래스 표로 떨어진다", () => {
    // 옛 데이터가 갑자기 시너지 없음으로 보이면 안 된다.
    expect(getSynergies("건슬링어", "DPS", null).map((s) => s.kind)).toEqual(["치적"]);
    expect(getSynergies("건슬링어", "DPS").map((s) => s.kind)).toEqual(["치적"]);
  });

  it("받아봤는데 비었으면(빈 배열) 시너지가 없는 게 맞다", () => {
    expect(getSynergies("건슬링어", "DPS", [])).toEqual([]);
  });

  it("서폿 버프는 트라이포드가 아니라 직업에서 나온다", () => {
    expect(getSynergies("바드", "SUPPORT", []).map((s) => s.kind)).toEqual(["서폿"]);
    // 딜 세팅을 한 서폿 직업은 버프를 주지 않는다.
    expect(getSynergies("발키리", "DPS", []).map((s) => s.kind)).toEqual([]);
  });

  it("표에 없는 종류는 무시한다", () => {
    expect(getSynergies("건슬링어", "DPS", [{ kind: "이상한것", value: "1%" }])).toEqual([]);
  });
});

describe("시너지 트라이포드 누락 경고", () => {
  it("받아봤는데 비어 있는 딜러만 경고한다", () => {
    expect(missingSynergy("건슬링어", "DPS", [])).toBe(true);
  });

  it("받아본 적이 없으면 경고하지 않는다", () => {
    expect(missingSynergy("건슬링어", "DPS", null)).toBe(false);
    expect(missingSynergy("건슬링어", "DPS", undefined)).toBe(false);
  });

  it("찍었으면 경고하지 않는다", () => {
    expect(missingSynergy("건슬링어", "DPS", [{ kind: "치적", value: "9%" }])).toBe(false);
  });

  it("서폿은 딜 시너지가 없어도 경고하지 않는다", () => {
    expect(missingSynergy("바드", "SUPPORT", [])).toBe(false);
  });
});

describe("겹친 시너지 수치", () => {
  it("같은 종류가 둘이면 수치를 더한다", () => {
    const result = partySynergies([
      { className: "데빌헌터", role: "DPS" }, // 치적 9%
      { className: "건슬링어", role: "DPS" }, // 치적 9%
    ]);
    const crit = result.find((s) => s.kind === "치적");
    expect(crit?.value).toBe("18%");
    expect(crit?.count).toBe(2);
  });

  it("하나뿐이면 그대로 둔다", () => {
    const result = partySynergies([{ className: "데빌헌터", role: "DPS" }]);
    expect(result.find((s) => s.kind === "치적")?.value).toBe("9%");
  });

  it("수치가 없는 서폿 버프는 더하지 않는다", () => {
    const result = partySynergies([
      { className: "바드", role: "SUPPORT" },
      { className: "도화가", role: "SUPPORT" },
    ]);
    expect(result.find((s) => s.kind === "서폿")?.value).toBe("");
  });
});

describe("시너지 중첩 규칙", () => {
  it("같은 직업 + 같은 각인은 중첩되지 않는다", () => {
    const result = partySynergies([
      { className: "데빌헌터", classEngraving: "핸드거너", role: "DPS" },
      { className: "데빌헌터", classEngraving: "핸드거너", role: "DPS" },
    ]);
    const crit = result.find((s) => s.kind === "치적");
    expect(crit?.value).toBe("9%");
    expect(crit?.count).toBe(1);
  });

  it("같은 직업이라도 각인이 다르면 중첩된다", () => {
    const result = partySynergies([
      { className: "데빌헌터", classEngraving: "핸드거너", role: "DPS" },
      { className: "데빌헌터", classEngraving: "피스메이커", role: "DPS" },
    ]);
    const crit = result.find((s) => s.kind === "치적");
    expect(crit?.value).toBe("18%");
    expect(crit?.count).toBe(2);
  });

  it("직업이 다르면 중첩된다", () => {
    const result = partySynergies([
      { className: "데빌헌터", classEngraving: "핸드거너", role: "DPS" },
      { className: "건슬링어", classEngraving: "피스메이커", role: "DPS" },
    ]);
    expect(result.find((s) => s.kind === "치적")?.value).toBe("18%");
  });
});
