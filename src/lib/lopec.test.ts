import { describe, expect, it } from "vitest";

import { isScoreBehind, parseLopecScore } from "./lopec";

/**
 * 로펙 페이로드 읽기.
 *
 * 아래 조각은 지어낸 것이 아니라 **실제 응답에서 잘라 온 것**이다. 같은 값이 두 가지
 * 모양으로 오는 것이 이 파일의 이유다.
 *
 *   - `RSC: 1`로 받으면 플라이트 텍스트라 따옴표가 날것이다
 *   - 페이지 HTML로 받으면 `self.__next_f.push()`의 문자열 안이라 한 번 이스케이프된다
 *
 * 지금은 RSC로만 부르지만, 그쪽이 막혀 HTML로 떨어질 때를 위해 둘 다 읽는다.
 */

/** RSC 응답. 따옴표가 날것이다. */
const RSC = String.raw`22",null,{"encodedName":"KafkaFelicia","specPoint":8235.293298315568}],["$","$L2",nul`;

/** 페이지 HTML. 스크립트 문자열 안이라 따옴표마다 역슬래시가 붙는다. */
const HTML = String.raw`ull,{\"encodedName\":\"KafkaFelicia\",\"specPoint\":8235.293298315568}],[`;

/** 같은 값이 담긴 다른 자리. `specPoint`가 사라져도 여기로 버틴다. */
const DB_SCORE = String.raw`:"최상","manaCost":772}},"cardData":null,"dbScore":8235.293298315568,"nowMedian":null,"`;

describe("로펙 점수 읽기", () => {
  it("RSC 응답에서 읽는다", () => {
    expect(parseLopecScore(RSC)).toBeCloseTo(8235.29, 2);
  });

  it("이스케이프된 HTML에서도 읽는다", () => {
    expect(parseLopecScore(HTML)).toBeCloseTo(8235.29, 2);
  });

  it("specPoint가 없으면 dbScore로 버틴다", () => {
    expect(parseLopecScore(DB_SCORE)).toBeCloseTo(8235.29, 2);
  });

  /*
   * 로펙이 모양을 바꾸거나 막으면 여기로 온다. 빈칸이 나오는 것이 맞다 —
   * 못 읽은 것을 0으로 적어 두면 화면이 "점수 0"이라고 거짓말을 한다.
   */
  it("아무 자리도 못 찾으면 null이다", () => {
    expect(parseLopecScore("<html>Just a moment...</html>")).toBeNull();
    expect(parseLopecScore("")).toBeNull();
  });

  it("점수로 볼 수 없는 값은 버린다", () => {
    expect(parseLopecScore(String.raw`"specPoint":0`)).toBeNull();
    expect(parseLopecScore(String.raw`"specPoint":-1`)).toBeNull();
    expect(parseLopecScore(String.raw`"specPoint":99999999999`)).toBeNull();
  });

  /* 앞자리가 못 읽을 값이어도 뒷자리가 남아 있으면 그걸 쓴다. */
  it("specPoint가 이상하면 dbScore를 본다", () => {
    expect(parseLopecScore(String.raw`"specPoint":null,"dbScore":7100.5`)).toBeCloseTo(7100.5, 2);
  });
});

/**
 * 뒤처짐 판정.
 *
 * 거꾸로 짜면 조용히 틀린다 — 표식이 영영 안 서거나(로펙이 죽어도 아무도 모른다)
 * 늘 서 있게 된다(전부 흐릿해져 아무 뜻이 없어진다).
 */
describe("로펙 점수가 뒤처졌나", () => {
  const TTL = 6 * 60 * 60 * 1000; // characters.ts의 SYNC_TTL_MS
  const at = (ms: number) => new Date(ms);

  it("함께 저장된 값은 뒤처지지 않는다", () => {
    const now = at(1_000_000);
    expect(isScoreBehind(8235, now, now, TTL)).toBe(false);
  });

  it("몇 분 늦은 것으로는 세우지 않는다", () => {
    // 자리를 옮기느라 5분 캐시로 다시 조회했고 그때 로펙만 한 번 실패했다.
    expect(isScoreBehind(8235, at(TTL + 600_000), at(TTL), TTL)).toBe(false);
  });

  it("갱신이 한 바퀴 도는 동안 실패했으면 세운다", () => {
    expect(isScoreBehind(8235, at(TTL * 3), at(TTL), TTL)).toBe(true);
  });

  /* 모르는 값으로 표식을 세우지 않는다(CLAUDE.md 3.4). */
  it("점수나 시각을 모르면 지나간다", () => {
    expect(isScoreBehind(null, at(TTL * 3), at(TTL), TTL)).toBe(false);
    expect(isScoreBehind(8235, null, at(TTL), TTL)).toBe(false);
    // 이 칸이 생기기 전에 저장된 행. 점수는 있는데 언제 받았는지를 모른다.
    expect(isScoreBehind(8235, at(TTL * 3), null, TTL)).toBe(false);
  });

  /* 로펙이 로아보다 나중일 수도 있다. 그건 뒤처진 것이 아니다. */
  it("로펙이 더 최신이면 뒤처진 것이 아니다", () => {
    expect(isScoreBehind(8235, at(TTL), at(TTL * 3), TTL)).toBe(false);
  });
});
