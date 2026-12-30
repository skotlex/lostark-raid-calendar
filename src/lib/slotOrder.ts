/**
 * 요일표 한 요일 안의 줄 순서.
 *
 * **끌어 놓은 순서(`RaidSlot.sortOrder`)가 시각보다 먼저다.** 미정은 시각이 없어 순서가
 * 곧 전부이고, 같은 시각에 공대가 둘 서는 요일도 흔하다. 대신 새로 만든 줄과 요일·시각을
 * 고친 줄은 맨 뒤가 아니라 **시각에 맞는 자리**에 끼운다. 그러지 않으면 20:00 레이드를
 * 추가할 때마다 23:00 아래에서 끌어 올려야 한다.
 */

export interface OrderedSlot {
  id: string;
  startTime: string;
}

/** 시각에 맞는 자리에 끼운다. 더 늦은 첫 줄의 앞이고, 없으면 맨 뒤다. */
export function insertByTime(ordered: readonly OrderedSlot[], slot: OrderedSlot): string[] {
  const rest = ordered.filter((s) => s.id !== slot.id);
  const later = rest.findIndex((s) => s.startTime > slot.startTime);
  const ids = rest.map((s) => s.id);
  ids.splice(later < 0 ? ids.length : later, 0, slot.id);
  return ids;
}

/**
 * 화면이 보낸 순서를 지금 있는 줄에 맞춘다.
 *
 * 끄는 사이 남이 줄을 내리거나 추가했을 수 있다. 없는 줄은 버리고, 화면이 몰랐던 줄은
 * 원래 순서대로 뒤에 붙인다.
 */
export function mergeOrder(current: readonly string[], requested: readonly string[]): string[] {
  const known = new Set(current);
  const picked = [...new Set(requested)].filter((id) => known.has(id));
  const seen = new Set(picked);
  return [...picked, ...current.filter((id) => !seen.has(id))];
}
