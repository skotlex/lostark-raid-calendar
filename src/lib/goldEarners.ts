/**
 * 골드를 어디까지 받는가.
 *
 * 게임 규칙이라 추측하지 않는다. 사용자가 확인해 준 값이다. 한도가 둘이고 서로
 * 다른 것을 센다.
 *
 *   **원정대 하나에서 주간 레이드 골드를 받는 캐릭터는 6명이다.**
 *   여섯을 다 지정했으면 그 밖의 캐릭터는 전부 **캐릭터 귀속**으로 받는다. 여섯을 못
 *   채웠으면 못 받는다. 무료 더보기는 2부에서 없어져 누구나 값을 치른다.
 *
 *   **그 6명도 한 캐릭터당 주 2개 레이드까지만 골드를 받는다.**
 *   2부(2026-12-23)에서 3개에서 줄었다. 세 번째부터는 0이다. 더보기 비용은 그대로 나간다.
 *
 * 세는 단위가 사람(Member)이 아니라 **원정대(Roster)**다. 계정이 여럿인 사람은 한
 * 사람 아래 원정대가 여럿이고, 원정대마다 따로 6명을 받는다. 사람 단위로 세면
 * 부계정이 통째로 골드를 못 받는 것으로 나온다.
 */

import type { GoldKind } from "./raidRewards";

/** 원정대 하나가 주간 골드를 받을 수 있는 캐릭터 수. */
export const GOLD_LIMIT = 6;

/**
 * 캐릭터 하나가 주간 골드를 받을 수 있는 레이드 수.
 *
 * **어느 둘인지는 순서가 정한다.** 게임에서 사람이 고르는 값이라 앱이 대신 정할 수
 * 없다. 기본은 보상이 큰 둘이고(손대지 않아도 최대가 된다), 숙제 화면에서 끌어
 * 옮기면 그 순서를 따른다(homework.ts).
 *
 * 넘긴 레이드는 골드가 0이지만 **더보기 비용은 그대로 센다.**
 */
export const RAID_GOLD_LIMIT = 2;

export interface GoldCandidate {
  id: string;
  itemLevel: number | null;
  combatPower: number | null;
  /** null이면 자동. 사람이 지정했으면 true/false가 박혀 있다 */
  goldEarner: boolean | null;
}

/**
 * 자동 선정 순서. 전투력이 먼저고, 같거나 둘 다 모르면 템레벨이다.
 *
 * 골드 지정 화면의 줄 순서도 이것을 쓴다. 따로 정렬하면 자동 여섯이 맨 위 여섯 줄과
 * 어긋난다.
 */
export function byGoldPriority(
  a: Pick<GoldCandidate, "itemLevel" | "combatPower">,
  b: Pick<GoldCandidate, "itemLevel" | "combatPower">,
): number {
  return (
    (b.combatPower ?? -1) - (a.combatPower ?? -1) || (b.itemLevel ?? -1) - (a.itemLevel ?? -1)
  );
}

/**
 * 이 원정대에서 골드를 받는 캐릭터의 id.
 *
 * **손으로 지정한 것이 있으면 그것만 따른다.** 없으면 전투력 상위 여섯이다.
 * 자동을 기본으로 두는 이유는, 캐릭터를 하나 키울 때마다 사람이 다시 지정하러
 * 들어와야 한다면 대부분 그냥 틀린 채로 둘 것이기 때문이다.
 *
 * 섞어 쓰지 않는다. 일부만 지정된 상태를 허용하면 "지정한 둘 + 자동 넷"이 되는데,
 * 그 넷이 왜 그 넷인지 화면에서 설명할 방법이 없다. 지정하는 순간 원정대 전체에
 * true/false를 박는다(characters/actions.ts).
 *
 * 전투력이 없는 캐릭터는 맨 뒤로 보낸다. 아직 조회되지 않았다는 뜻이라 상위로
 * 올릴 근거가 없다.
 */
export function goldEarnerIds(characters: readonly GoldCandidate[]): Set<string> {
  const picked = characters.filter((c) => c.goldEarner === true);
  if (picked.length > 0) {
    return new Set(picked.slice(0, GOLD_LIMIT).map((c) => c.id));
  }

  const auto = [...characters]
    .sort(byGoldPriority)
    .slice(0, GOLD_LIMIT);
  return new Set(auto.map((c) => c.id));
}

/**
 * 캐릭터마다 골드를 받는 방식.
 *
 * 여섯이 다 차야 나머지가 귀속 골드를 받는다. 덜 찼으면 게임이 입장할 때 지정할지를
 * 묻고, 지정하지 않으면 골드가 없다.
 */
export function goldKinds(characters: readonly GoldCandidate[]): Map<string, GoldKind> {
  const earners = goldEarnerIds(characters);
  const rest: GoldKind = earners.size >= GOLD_LIMIT ? "bound" : "none";
  return new Map(characters.map((c) => [c.id, earners.has(c.id) ? "full" : rest]));
}

/** 이 원정대를 사람이 지정해 두었는가. 화면에서 "자동"과 구분해 알린다. */
export function isManual(characters: readonly GoldCandidate[]): boolean {
  return characters.some((c) => c.goldEarner !== null);
}

/**
 * 원정대가 없는 캐릭터를 묶는 열쇠.
 *
 * 편성 칸에 남이 대신 쳐 넣어 만들어진 캐릭터는 원정대가 비어 있다. 주인이 한 번
 * 불러오면 붙지만, 그 전까지도 골드 계산은 돌아야 한다. 그래서 원정대 없는 것들을
 * 한 묶음으로 보고 같은 6명 규칙을 적용한다.
 *
 * 이것이 정답은 아니다. 계정이 여럿인 사람의 미지정 캐릭터가 한 묶음에 섞이면 6명이
 * 실제와 어긋난다. 그래서 화면이 "원정대를 불러오면 정확해진다"고 알린다.
 */
export const NO_ROSTER = "";
