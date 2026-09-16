/**
 * 칸에 세울 점수를 무엇으로 볼 것인가.
 *
 * 로아 공식 **전투력**과 로펙(lopec.kr)의 **로펙 점수** 둘 다 캐릭터의 세기를 말하는
 * 값인데, 길드마다 사람마다 보는 쪽이 다르다. 칸이 좁아 둘을 나란히 세울 수는 없어
 * 하나를 고르게 한다.
 *
 * **보기 방식(`view.ts`)과 달리 편성표에 매이지 않는다.** 편성표 카드·간략 보기뿐
 * 아니라 캐릭터 관리와 숙제 화면까지 같은 값을 보여주므로, 토글도 편성표 머리줄이
 * 아니라 모든 화면이 공유하는 계정 메뉴에 선다.
 *
 * 테마·보기와 같은 이유로 **쿠키에 담는다.** 서버가 첫 HTML부터 맞는 숫자를 그리면
 * 전투력으로 한 번 그렸다가 로펙으로 바뀌는 번쩍임이 없다(CLAUDE.md 4장).
 */
export const SPEC_VIEW_COOKIE = "loa_spec_view";

/** 1년. 브라우저를 닫아도 남아야 한다. */
const MAX_AGE = 60 * 60 * 24 * 365;

export type SpecView = "combat" | "lopec";

/**
 * 쿠키 값에서 읽는다. 서버·클라이언트 양쪽에서 쓴다.
 *
 * **기본이 전투력이다.** 로아가 직접 주는 값이라 누구에게나 차 있고, 로펙은 한 번
 * 동기화가 돌아야 채워진다. 기본을 로펙으로 두면 처음 들어온 사람 화면이 통째로
 * 빈칸이 된다.
 */
export function toSpecView(value: string | undefined | null): SpecView {
  return value === "lopec" ? "lopec" : "combat";
}

/** 그 보기가 읽을 값. 라벨과 숫자가 갈리지 않도록 한곳에서 고른다. */
export function specLabel(view: SpecView): string {
  return view === "lopec" ? "로펙" : "전투력";
}

export function specValue(
  view: SpecView,
  character: { combatPower: number | null; lopecScore: number | null } | null | undefined,
): number | null {
  if (!character) return null;
  return view === "lopec" ? character.lopecScore : character.combatPower;
}

/**
 * 지금 보고 있는 값이 스펙보다 뒤처졌나.
 *
 * **전투력에는 이런 것이 없다.** 로아가 스펙과 한 응답에 함께 주므로 둘이 갈릴 수가
 * 없다. 로펙만 따로 받아오는 값이라(lopec.ts) 그쪽만 실패하면 방금 받은 템레벨 옆에
 * 옛날 점수가 선다. 판정은 서버에 있다(`characters.ts`의 `isLopecStale`).
 */
export function specStale(
  view: SpecView,
  character: { lopecStale: boolean } | null | undefined,
): boolean {
  return view === "lopec" && !!character?.lopecStale;
}

/**
 * 뒤처진 값에 붙는 설명.
 *
 * 흐릿한 점선만 있으면 무엇이 잘못됐는지 알 수 없다. 얹으면 뜨는 글로 답한다.
 * **경고가 아니다** — 값은 그대로 서 있고 아무것도 막지 않는다(CLAUDE.md 3.4).
 */
export const SPEC_STALE_NOTE =
  "로펙 점수를 다시 받아오지 못했습니다. 스펙보다 오래된 값입니다";

export function applySpecView(view: SpecView) {
  document.cookie = `${SPEC_VIEW_COOKIE}=${view}; path=/; max-age=${MAX_AGE}; samesite=lax`;
}
