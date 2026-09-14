/**
 * 편성 자리.
 *
 * 8인 레이드는 **4인 파티 둘**로 구성된다. 시너지가 파티 단위로 적용되므로
 * 화면도 데이터도 이 구조를 그대로 따른다.
 *
 *   1파티: 딜1 딜2 딜3 폿1
 *   2파티: 딜4 딜5 딜6 폿2
 *
 * 4인 레이드(세르카, 지평의 성당 …)는 **1파티만** 쓴다. 자리 이름을 따로 두지 않고
 * 8인의 1파티를 그대로 쓰므로, 8인으로 만들었던 슬롯을 4인으로 바꿔도 앞 넷은 남는다.
 */

export type PartySize = 4 | 8;

export const DEFAULT_PARTY_SIZE: PartySize = 8;

export type PositionKind = "DPS" | "SUP";

export const PARTY_1 = ["DPS1", "DPS2", "DPS3", "SUP1"] as const;
export const PARTY_2 = ["DPS4", "DPS5", "DPS6", "SUP2"] as const;

/** 파티 순서대로. 화면 배치와 저장 순서가 같다. */
export const PARTIES: readonly (readonly string[])[] = [PARTY_1, PARTY_2];

export const ALL_POSITIONS: string[] = [...PARTY_1, ...PARTY_2];

export function isPartySize(value: unknown): value is PartySize {
  return value === 4 || value === 8;
}

/** 인원에 맞는 파티 목록. 4인은 1파티만. */
export function partiesFor(size: PartySize): readonly (readonly string[])[] {
  return size === 4 ? [PARTY_1] : PARTIES;
}

/** 인원에 맞는 자리 목록. */
export function positionsFor(size: PartySize): string[] {
  return partiesFor(size).flat();
}

export function positionKind(position: string): PositionKind | null {
  if (position.startsWith("DPS")) return "DPS";
  if (position.startsWith("SUP")) return "SUP";
  return null;
}

/*
 * 미정 슬롯의 자리.
 *
 * **미정은 파티가 아니라 원정대마다 따로 도는 레이드다.** 사람을 모으지 않으니 딜/폿
 * 자리도, 8명 한도도 뜻이 없다. 그래서 번호만 붙은 자리를 필요한 만큼 만든다
 * (`SOLO1`, `SOLO2` …). 번호는 저장 키일 뿐 화면에 나오지 않는다 — 화면은 원정대로
 * 묶어 그린다(board.ts의 RosterLaneView).
 *
 * `position`이 자유 문자열이라 스키마는 그대로다. (slotId, weekStart, position) 유니크가
 * 그대로 중복을 막는다.
 */
const SOLO_PREFIX = "SOLO";
const SOLO_PATTERN = /^SOLO[1-9]\d*$/;

/**
 * "빈 자리 아무 곳." 미정 슬롯에 새로 넣을 때 쓴다. 번호는 서버가 고른다.
 *
 * 화면이 번호를 고르면 둘이 동시에 넣을 때 같은 번호를 집어 뒤에 누른 쪽이 앞사람을
 * 덮는다(upsert). 서버가 고르면 유니크 제약에 걸려 다음 번호로 다시 간다.
 */
export const NEW_SEAT = "NEW";

export function isSoloPosition(position: string): boolean {
  return SOLO_PATTERN.test(position);
}

/** 비어 있는 가장 작은 번호. 지운 자리를 다시 쓰므로 번호가 끝없이 커지지 않는다. */
export function nextSoloPosition(taken: Iterable<string>): string {
  const used = new Set(taken);
  for (let n = 1; ; n += 1) {
    const position = `${SOLO_PREFIX}${n}`;
    if (!used.has(position)) return position;
  }
}

/**
 * "DPS1" → "딜러 1", "SUP2" → "서폿 2"
 *
 * 미정 자리는 빈 글자다. 번호가 가리키는 것이 없어 이력·고정 현황에 `자리 3`을 적으면
 * 없는 자리 배치를 읽게 된다. 붙이는 쪽이 빈 조각을 건너뛴다.
 */
export function positionLabel(position: string): string {
  const kind = positionKind(position);
  const index = position.replace(/\D/g, "");
  if (kind === "DPS") return `딜러 ${index}`;
  if (kind === "SUP") return `서폿 ${index}`;
  if (isSoloPosition(position) || position.startsWith(NEW_SEAT)) return "";
  return position;
}

/** 이 자리가 몇 번째 파티인가. 0-based. */
export function partyIndexOf(position: string): number {
  return PARTY_2.includes(position as (typeof PARTY_2)[number]) ? 1 : 0;
}

/**
 * 유효한 자리 이름인지. API 입력 검증에 쓴다.
 *
 * 인원을 넘기면 그 슬롯에 있는 자리인지까지 본다. 4인 슬롯에 2파티 자리가 들어오면
 * 화면에 나오지 않는 유령 배정이 되므로 여기서 걸러야 한다.
 */
export function isValidPosition(position: string, size: PartySize = DEFAULT_PARTY_SIZE): boolean {
  return positionsFor(size).includes(position);
}

/**
 * 미정 슬롯에 올 수 있는 자리.
 *
 * 번호 자리와 "아무 곳"에 더해 **파티 자리 여덟도 받는다.** 원정대로 묶기 전에 넣어 둔
 * 배정이 `DPS1`~`SUP2`로 남아 있고, 승계가 그 이름을 그대로 다음 주로 복사한다. 그걸
 * 거절하면 화면에는 서 있는데 빼지도 고정을 풀지도 못하는 칸이 된다.
 */
export function isValidUndecidedPosition(position: string): boolean {
  return position === NEW_SEAT || isSoloPosition(position) || ALL_POSITIONS.includes(position);
}
