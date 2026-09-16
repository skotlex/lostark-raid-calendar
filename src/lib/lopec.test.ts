import { describe, expect, it } from "vitest";

import { parseLopec, scoreLag } from "./lopec";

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

/** 점수와 전투력이 함께 있는 조각. 둘을 견주는 것이 뒤처짐 판정의 1순위다. */
const WITH_POWER = String.raw`"combatPower":8453.64,"class":"건슬링어","specPoint":8235.293298315568}`;

describe("로펙 점수 읽기", () => {
  it("RSC 응답에서 읽는다", () => {
    expect(parseLopec(RSC)?.score).toBeCloseTo(8235.29, 2);
  });

  it("이스케이프된 HTML에서도 읽는다", () => {
    expect(parseLopec(HTML)?.score).toBeCloseTo(8235.29, 2);
  });

  it("specPoint가 없으면 dbScore로 버틴다", () => {
    expect(parseLopec(DB_SCORE)?.score).toBeCloseTo(8235.29, 2);
  });

  it("로펙이 본 전투력도 함께 꺼낸다", () => {
    expect(parseLopec(WITH_POWER)?.combatPower).toBeCloseTo(8453.64, 2);
  });

  /* 전투력이 없어도 점수는 살린다. 견줄 수 없을 뿐 값은 쓸 수 있다. */
  it("전투력이 없으면 점수만 준다", () => {
    const parsed = parseLopec(RSC);
    expect(parsed?.score).toBeCloseTo(8235.29, 2);
    expect(parsed?.combatPower).toBeNull();
  });

  /*
   * 로펙이 모양을 바꾸거나 막으면 여기로 온다. 빈칸이 나오는 것이 맞다 —
   * 못 읽은 것을 0으로 적어 두면 화면이 "점수 0"이라고 거짓말을 한다.
   */
  it("아무 자리도 못 찾으면 null이다", () => {
    expect(parseLopec("<html>Just a moment...</html>")).toBeNull();
    expect(parseLopec("")).toBeNull();
  });

  it("점수로 볼 수 없는 값은 버린다", () => {
    expect(parseLopec(String.raw`"specPoint":0`)).toBeNull();
    expect(parseLopec(String.raw`"specPoint":-1`)).toBeNull();
    expect(parseLopec(String.raw`"specPoint":99999999999`)).toBeNull();
  });

  /* 앞자리가 못 읽을 값이어도 뒷자리가 남아 있으면 그걸 쓴다. */
  it("specPoint가 이상하면 dbScore를 본다", () => {
    expect(parseLopec(String.raw`"specPoint":null,"dbScore":7100.5`)?.score).toBeCloseTo(
      7100.5,
      2,
    );
  });
});

/**
 * 뒤처짐 판정.
 *
 * 거꾸로 짜면 조용히 틀린다 — 표식이 영영 안 서거나(로펙이 묵어도 아무도 모른다)
 * 늘 서 있게 된다(전부 점선이라 아무 뜻이 없어진다).
 */
describe("저장된 로펙 점수가 뒤처졌나", () => {
  const TTL = 6 * 60 * 60 * 1000; // characters.ts의 SYNC_TTL_MS
  const at = (ms: number) => new Date(ms);
  const now = at(1_000_000);

  /* --- 1순위: 로펙이 본 전투력 --- */

  it("전투력이 같으면 성한 점수다", () => {
    expect(scoreLag(8235, 8453.64, 8453.64, now, now, TTL)).toBeNull();
  });

  it("전투력이 다르면 로펙이 옛 스펙으로 잰 것이다", () => {
    // 장비를 올렸는데 아무도 로펙에 안 들러 캐시가 그대로다.
    expect(scoreLag(8235, 8600.1, 8453.64, now, now, TTL)).toBe("behind");
  });

  /*
   * 시각이 멀쩡해도 전투력이 갈리면 잡는다. 이게 1순위인 이유다 —
   * 우리 조회는 방금 성공했는데 로펙 쪽이 묵은 경우가 실제로 흔하다.
   */
  it("전투력이 이기고 시각은 보지 않는다", () => {
    expect(scoreLag(8235, 8600.1, 8453.64, now, now, TTL)).toBe("behind");
    expect(scoreLag(8235, 8453.64, 8453.64, at(TTL * 9), at(TTL), TTL)).toBeNull();
  });

  /* --- 2순위: 두 시각의 차 --- */

  it("전투력을 모르면 시각으로 떨어진다", () => {
    expect(scoreLag(8235, 8453.64, null, at(TTL * 3), at(TTL), TTL)).toBe("missed");
  });

  it("몇 분 늦은 것으로는 세우지 않는다", () => {
    // 자리를 옮기느라 5분 캐시로 다시 조회했고 그때 로펙만 한 번 실패했다.
    expect(scoreLag(8235, 8453.64, null, at(TTL + 600_000), at(TTL), TTL)).toBeNull();
  });

  /* --- 모르면 지나간다(CLAUDE.md 3.4) --- */

  it("점수가 없으면 뒤처질 것도 없다", () => {
    expect(scoreLag(null, 8600.1, 8453.64, at(TTL * 3), at(TTL), TTL)).toBeNull();
  });

  it("양쪽 다 모르면 지나간다", () => {
    // 이 칸이 생기기 전에 저장된 행. 점수는 있는데 견줄 것도 시각도 없다.
    expect(scoreLag(8235, null, null, at(TTL * 3), null, TTL)).toBeNull();
    expect(scoreLag(8235, null, null, null, at(TTL), TTL)).toBeNull();
  });

  /* 로펙이 우리보다 나중일 수도 있다. 그건 뒤처진 것이 아니다. */
  it("로펙 조회가 더 최신이면 세우지 않는다", () => {
    expect(scoreLag(8235, 8453.64, null, at(TTL), at(TTL * 3), TTL)).toBeNull();
  });
});
