import { describe, expect, it } from "vitest";

import { parseLopecScore } from "./lopec";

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
