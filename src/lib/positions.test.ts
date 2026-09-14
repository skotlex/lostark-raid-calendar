import { describe, expect, it } from "vitest";

import {
  NEW_SEAT,
  isSoloPosition,
  isValidPosition,
  isValidUndecidedPosition,
  nextSoloPosition,
  positionLabel,
} from "./positions";

describe("미정 자리", () => {
  it("번호 자리만 SOLO로 본다", () => {
    expect(isSoloPosition("SOLO1")).toBe(true);
    expect(isSoloPosition("SOLO12")).toBe(true);
    expect(isSoloPosition("SOLO0")).toBe(false);
    expect(isSoloPosition("SOLO")).toBe(false);
    expect(isSoloPosition("DPS1")).toBe(false);
  });

  it("비어 있는 가장 작은 번호를 고른다", () => {
    expect(nextSoloPosition([])).toBe("SOLO1");
    expect(nextSoloPosition(["SOLO1", "SOLO2"])).toBe("SOLO3");
    // 지운 번호를 다시 쓴다
    expect(nextSoloPosition(["SOLO1", "SOLO3"])).toBe("SOLO2");
    // 옛 파티 자리는 번호와 겹치지 않는다
    expect(nextSoloPosition(["DPS1", "SUP1"])).toBe("SOLO1");
  });

  it("여덟을 넘어도 번호가 이어진다", () => {
    const taken = Array.from({ length: 12 }, (_, i) => `SOLO${i + 1}`);
    expect(nextSoloPosition(taken)).toBe("SOLO13");
  });

  it("미정에는 번호·빈 자리·옛 파티 자리가 온다", () => {
    expect(isValidUndecidedPosition(NEW_SEAT)).toBe(true);
    expect(isValidUndecidedPosition("SOLO20")).toBe(true);
    expect(isValidUndecidedPosition("SUP2")).toBe(true);
    expect(isValidUndecidedPosition("MOVING:x")).toBe(false);
  });

  it("요일이 있는 슬롯에는 미정 자리가 오지 않는다", () => {
    expect(isValidPosition(NEW_SEAT)).toBe(false);
    expect(isValidPosition("SOLO1")).toBe(false);
  });

  it("미정 자리는 이름이 없다", () => {
    expect(positionLabel("SOLO3")).toBe("");
    expect(positionLabel(NEW_SEAT)).toBe("");
    expect(positionLabel(`${NEW_SEAT}:roster`)).toBe("");
    expect(positionLabel("SUP2")).toBe("서폿 2");
  });
});
