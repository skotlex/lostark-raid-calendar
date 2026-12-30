import { describe, expect, it } from "vitest";

import { insertByTime, mergeOrder } from "./slotOrder";

const at = (id: string, startTime: string) => ({ id, startTime });

describe("시각에 맞는 자리", () => {
  const day = [at("a", "20:00"), at("b", "21:00"), at("c", "22:00")];

  it("더 늦은 첫 줄 앞에 선다", () => {
    expect(insertByTime(day, at("n", "20:30"))).toEqual(["a", "n", "b", "c"]);
  });

  it("같은 시각이면 먼저 있던 줄 뒤다", () => {
    expect(insertByTime(day, at("n", "21:00"))).toEqual(["a", "b", "n", "c"]);
  });

  it("미정처럼 시각이 모두 같으면 맨 뒤다", () => {
    expect(insertByTime([at("a", "00:00"), at("b", "00:00")], at("n", "00:00"))).toEqual([
      "a",
      "b",
      "n",
    ]);
  });

  it("이미 있는 줄은 옮긴다", () => {
    expect(insertByTime(day, at("a", "23:00"))).toEqual(["b", "c", "a"]);
  });
});

describe("화면이 보낸 순서", () => {
  it("그대로 따른다", () => {
    expect(mergeOrder(["a", "b", "c"], ["c", "a", "b"])).toEqual(["c", "a", "b"]);
  });

  it("없는 줄과 겹친 줄은 버리고 몰랐던 줄은 뒤에 붙인다", () => {
    expect(mergeOrder(["a", "b", "new"], ["b", "gone", "b", "a"])).toEqual(["b", "a", "new"]);
  });
});
