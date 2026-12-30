import "server-only";

import type { Prisma } from "@/generated/prisma/client";

import { logEvent } from "./history";
import { UNDECIDED, isEditableWeek, isUndecided, liveWeekForDay } from "./week";
import { DEFAULT_PARTY_SIZE, type PartySize, isPartySize } from "./positions";
import { prisma } from "./prisma";
import { insertByTime, mergeOrder } from "./slotOrder";
import { raidEntryCut } from "./raidRewards";
import {
  MAX_SCORE_CUT,
  belowEntryMessage,
  isBelowEntry,
  isScoreCut,
  scoreCutNumber,
} from "./scoreCut";
import { raidLabel, sizeFor } from "./raids";

/** 고정 요일표의 한 칸. 주차 개념이 없고 영속적이다. */
export interface SlotView {
  id: string;
  dayOfWeek: number;
  startTime: string;
  raidName: string;
  difficulty: string | null;
  /** 4인이면 1파티만 쓴다. */
  partySize: PartySize;
  keepRoster: boolean;
  /** 미정을 파티로 도는가. 읽을 때는 `isPartyRun`을 거친다(raids.ts) */
  partyMode: boolean;
  /** 공대가 건 전투력 컷. 안내일 뿐 배치를 막지 않는다(scoreCut.ts). */
  powerCut: number | null;
  sortOrder: number;
}

/**
 * 요일표 변경을 기록에 남긴다.
 *
 * 누구나 남의 슬롯을 고치고 내릴 수 있으므로(하드 블로킹을 두지 않는다), 무엇이
 * 어떻게 바뀌었는지는 남아 있어야 한다. 편성 변경과 같은 표에 쌓아 한 줄로 읽는다.
 */
function log(
  instanceId: string,
  action: string,
  slotId: string | null,
  actorLabel: string | null | undefined,
  detail: Prisma.InputJsonObject,
): Promise<void> {
  return logEvent({ instanceId, action, slotId, actorLabel, detail });
}

export class SlotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SlotError";
  }
}

const slotSelect = {
  id: true,
  dayOfWeek: true,
  startTime: true,
  raidName: true,
  difficulty: true,
  partySize: true,
  keepRoster: true,
  partyMode: true,
  powerCut: true,
  sortOrder: true,
} as const;

type SlotRow = {
  id: string;
  dayOfWeek: number;
  startTime: string;
  raidName: string;
  difficulty: string | null;
  partySize: number;
  keepRoster: boolean;
  partyMode: boolean;
  powerCut: number | null;
  sortOrder: number;
};

/**
 * 화면에 넘길 필드만 골라 담는다.
 *
 * 스프레드(`{...row}`)를 쓰면 호출부가 관계를 함께 조회했을 때 그 원본까지 딸려 간다.
 * Prisma의 Decimal은 클라이언트 컴포넌트로 넘길 수 없어 그대로 터진다.
 */
export function toSlotView(row: SlotRow): SlotView {
  return {
    id: row.id,
    dayOfWeek: row.dayOfWeek,
    startTime: row.startTime,
    raidName: row.raidName,
    difficulty: row.difficulty,
    // 옛 행이나 손으로 고친 값이 4도 8도 아닐 수 있다. 화면이 깨지지 않게 8인으로 읽는다.
    partySize: isPartySize(row.partySize) ? row.partySize : DEFAULT_PARTY_SIZE,
    keepRoster: row.keepRoster,
    partyMode: row.partyMode,
    powerCut: row.powerCut,
    sortOrder: row.sortOrder,
  };
}

/**
 * 슬롯을 세우는 순서. 요일표와 편성표·고정 현황이 함께 쓴다.
 *
 * 끌어 놓은 순서가 시각보다 먼저다(slotOrder.ts). 시각은 순서가 겹칠 때만 본다.
 */
export const SLOT_ORDER = [
  { dayOfWeek: "asc" },
  { sortOrder: "asc" },
  { startTime: "asc" },
] satisfies Prisma.RaidSlotOrderByWithRelationInput[];

/** 한 요일의 줄 번호를 이 순서대로 다시 매긴다. 달라진 줄만 쓴다. */
async function renumber(
  tx: Prisma.TransactionClient,
  current: readonly { id: string; sortOrder: number }[],
  ids: readonly string[],
): Promise<boolean> {
  const was = new Map(current.map((s) => [s.id, s.sortOrder]));
  let changed = false;
  for (const [index, id] of ids.entries()) {
    if (was.get(id) === index) continue;
    await tx.raidSlot.update({ where: { id }, data: { sortOrder: index } });
    changed = true;
  }
  return changed;
}

function daySlots(tx: Prisma.TransactionClient, instanceId: string, dayOfWeek: number) {
  return tx.raidSlot.findMany({
    where: { instanceId, dayOfWeek, archivedAt: null },
    select: { id: true, startTime: true, sortOrder: true },
    orderBy: SLOT_ORDER,
  });
}

/** 새로 만들었거나 요일·시각이 바뀐 줄을 시각에 맞는 자리에 끼운다. */
async function placeByTime(
  tx: Prisma.TransactionClient,
  instanceId: string,
  slot: { id: string; dayOfWeek: number; startTime: string },
): Promise<void> {
  const current = await daySlots(tx, instanceId, slot.dayOfWeek);
  await renumber(tx, current, insertByTime(current, slot));
}

/** 한 요일 안의 순서를 바꾼다. 요일·시각·편성은 건드리지 않는다. */
export async function reorderSlots(
  instanceId: string,
  dayOfWeek: number,
  slotIds: readonly string[],
  actorLabel?: string | null,
): Promise<void> {
  const changed = await prisma.$transaction(async (tx) => {
    const current = await daySlots(tx, instanceId, dayOfWeek);
    return renumber(tx, current, mergeOrder(current.map((s) => s.id), slotIds));
  });
  // 남의 화면은 이 한 줄을 보고 다시 그린다(presence.ts). 빠지면 새로고침 전까지 옛 순서다.
  if (changed) await log(instanceId, "slot_reorder", null, actorLabel, { dayOfWeek });
}

/** 보관 처리한 슬롯은 뺀다. 과거 주차 기록은 남지만 요일표에는 나오지 않는다. */
export async function listSlots(instanceId: string): Promise<SlotView[]> {
  const rows = await prisma.raidSlot.findMany({
    where: { instanceId, archivedAt: null },
    select: slotSelect,
    orderBy: SLOT_ORDER,
  });
  return rows.map(toSlotView);
}

export interface SlotInput {
  /** 0=일 … 6=토, 7=미정(week.ts의 UNDECIDED) */
  dayOfWeek: number;
  startTime: string;
  raidName: string;
  difficulty?: string | null;
  /** 보통은 비워 둔다. 레이드 이름에서 끌어낸다. */
  partySize?: number;
  keepRoster?: boolean;
  /** 미정에서만 뜻이 있다. true면 파티, 아니면 동료 모드 */
  partyMode?: boolean;
  /** 숫자만 온다. 부등호는 화면이 붙인다(scoreCut.ts). null이면 컷 없음. */
  powerCut?: number | null;
}

/** "20:00" 형식만 받는다. 자유 입력을 두면 정렬이 무너진다. */
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * 미정 슬롯이 갖는 시각.
 *
 * 요일을 못 정한 칸에 시각이 있을 수 없다. 그래도 컬럼이 필수라 한 값으로 몰아둔다.
 * 화면은 미정이면 이 값을 그리지 않고 "-"를 찍으므로(isUndecided) 눈에 띄지 않고,
 * 미정 칸끼리의 정렬만 한 자리에 모인다.
 */
const UNDECIDED_TIME = "00:00";

function validate(input: SlotInput) {
  if (!Number.isInteger(input.dayOfWeek) || input.dayOfWeek < 0 || input.dayOfWeek > UNDECIDED) {
    throw new SlotError("요일을 골라 주세요");
  }
  // 미정 칸은 시각을 묻지 않는다. 폼도 그 칸을 잠가 둔다.
  if (!isUndecided(input.dayOfWeek) && !TIME_PATTERN.test(input.startTime)) {
    throw new SlotError("시간은 20:00 형식으로 입력해 주세요");
  }
  if (!input.raidName.trim()) {
    throw new SlotError("레이드 이름을 입력해 주세요");
  }
  if (input.partySize !== undefined && !isPartySize(input.partySize)) {
    throw new SlotError("인원은 4인 또는 8인입니다");
  }
  // 잘못 친 값을 조용히 0이나 null로 떨어뜨리지 않는다. 컷을 걸어 둔 줄 알고
  // 넘어가면 안내가 없는 것보다 나쁘다.
  const entry = raidEntryCut(input.raidName, input.difficulty).minCombatPower;
  const cut = input.powerCut ?? null;
  if (!isScoreCut(cut)) {
    throw new SlotError(`전투력 컷은 1부터 ${scoreCutNumber(MAX_SCORE_CUT)} 사이의 숫자입니다`);
  }
  // 폼이 먼저 막지만 요청은 폼을 거치지 않고도 온다.
  if (entry !== null && isBelowEntry(cut, entry)) {
    throw new SlotError(belowEntryMessage(entry));
  }
}

function normalize(input: SlotInput) {
  const trim = (v: string | null | undefined) => {
    const t = v?.trim();
    return t ? t : null;
  };
  return {
    dayOfWeek: input.dayOfWeek,
    startTime: isUndecided(input.dayOfWeek) ? UNDECIDED_TIME : input.startTime,
    raidName: input.raidName.trim(),
    difficulty: trim(input.difficulty),
    // 4인인지 8인인지는 레이드가 정하는 값이라 사람에게 묻지 않는다.
    // 프리셋에 없는 이름은 8인으로 둔다(sizeFor).
    partySize: isPartySize(input.partySize) ? input.partySize : sizeFor(input.raidName),
    keepRoster: input.keepRoster ?? false,
    partyMode: input.partyMode ?? false,
    powerCut: input.powerCut ?? null,
  };
}

export async function createSlot(
  instanceId: string,
  input: SlotInput,
  actorLabel?: string | null,
): Promise<SlotView> {
  validate(input);
  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.raidSlot.create({
      data: {
        instanceId,
        // 이번 주는 이미 승계를 마친 것으로 둔다. 지난 주에 이 슬롯은 없었으니 넘어올
        // 배정도 없고, 비워두면 board.ts의 승계가 이 슬롯 하나 때문에 한 번 더 돌아
        // "주간 초기화"가 슬롯을 만들 때마다 한 줄씩 남는다.
        carriedWeek: liveWeekForDay(input.dayOfWeek),
        ...normalize(input),
      },
      select: slotSelect,
    });
    await placeByTime(tx, instanceId, created);
    return created;
  });

  await log(instanceId, "slot_create", row.id, actorLabel, {
    raid: raidLabel(row.raidName, row.difficulty),
    dayOfWeek: row.dayOfWeek,
    startTime: row.startTime,
  });

  return toSlotView(row);
}

export async function updateSlot(
  instanceId: string,
  slotId: string,
  input: SlotInput,
  actorLabel?: string | null,
): Promise<SlotView> {
  validate(input);
  const row = await prisma.$transaction(async (tx) => {
    const before = await tx.raidSlot.findFirst({
      where: { id: slotId, instanceId },
      select: { dayOfWeek: true, startTime: true },
    });
    if (!before) throw new SlotError("슬롯을 찾을 수 없습니다");

    const updated = await tx.raidSlot.update({
      where: { id: slotId },
      data: normalize(input),
      select: slotSelect,
    });
    // 난이도나 컷만 고쳤으면 끌어 놓은 자리를 지킨다.
    if (before.dayOfWeek !== updated.dayOfWeek || before.startTime !== updated.startTime) {
      await placeByTime(tx, instanceId, updated);
    }
    return updated;
  });

  await log(instanceId, "slot_update", row.id, actorLabel, {
    raid: raidLabel(row.raidName, row.difficulty),
    dayOfWeek: row.dayOfWeek,
    startTime: row.startTime,
  });

  return toSlotView(row);
}

/**
 * 레이드 단위 리셋 제외 토글.
 *
 * 켜는 순간 이번 주 편성이 다음 주로 넘어가게 된다.
 *
 * **자리 고정도 함께 움직인다.** 켜면 그 주 인원 전체에 핀이 꽂히고, 끄면 모두 빠진다.
 * 그러지 않으면 "전원 고정"이라 해놓고 카드에는 아무 표시가 없어, 무엇이 넘어가는지
 * 칸을 보고는 알 수 없다. 한 명만 풀면 더 이상 "전원"이 아니므로 토글이 꺼진다
 * (board.ts의 setPinned).
 */
export async function setKeepRoster(
  instanceId: string,
  slotId: string,
  keepRoster: boolean,
  weekStart: Date,
  actorLabel?: string | null,
): Promise<void> {
  const result = await prisma.raidSlot.updateMany({
    where: { id: slotId, instanceId },
    data: { keepRoster },
  });
  if (result.count === 0) throw new SlotError("슬롯을 찾을 수 없습니다");

  /*
   * 자리 핀을 함께 움직인다. 대상은 **부르는 쪽이 넘긴 주차 그대로**다.
   *
   * 편성표에서는 보고 있는 주차, 고정 현황에서는 그 자리가 실제로 놓인 주차가 온다
   * (PinnedEntry.week). 여기서 다시 계산하면 30시간 창 안에 화요일 자리가 엉뚱한
   * 주차에서 뒤집힌다.
   */
  const slot = await prisma.raidSlot.findUnique({
    where: { id: slotId },
    select: { dayOfWeek: true },
  });
  if (!isEditableWeek(weekStart, slot?.dayOfWeek ?? 0)) {
    throw new SlotError("지난 주 편성은 고칠 수 없습니다");
  }

  await prisma.assignment.updateMany({
    where: { slotId, weekStart },
    data: { pinned: keepRoster },
  });

  await log(instanceId, "slot_keep", slotId, actorLabel, {
    raid: await slotLabel(slotId),
    keepRoster,
  });
}

/** 기록에 남길 이름. 슬롯이 그새 사라졌으면 빈 값으로 둔다. */
async function slotLabel(slotId: string): Promise<string> {
  const row = await prisma.raidSlot.findUnique({
    where: { id: slotId },
    select: { raidName: true, difficulty: true },
  });
  return row ? raidLabel(row.raidName, row.difficulty) : "";
}

/**
 * 삭제하지 않고 보관한다.
 *
 * 실제로 지우면 과거 주차의 편성 기록까지 함께 사라진다. 누가 언제 무엇을 갔는지가
 * 이 앱의 유일한 기록이므로 되돌릴 수 없는 삭제를 기본으로 두지 않는다.
 */
export async function archiveSlot(
  instanceId: string,
  slotId: string,
  actorLabel?: string | null,
): Promise<void> {
  // 이름은 지우기 전에 읽는다. 내린 뒤에는 목록에서 찾을 수 없다.
  const label = await slotLabel(slotId);

  const result = await prisma.raidSlot.updateMany({
    where: { id: slotId, instanceId, archivedAt: null },
    data: { archivedAt: new Date() },
  });
  if (result.count === 0) throw new SlotError("슬롯을 찾을 수 없습니다");

  await log(instanceId, "slot_archive", slotId, actorLabel, { raid: label });
}
