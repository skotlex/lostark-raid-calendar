import "server-only";

import { Prisma } from "@/generated/prisma/client";

import {
  ASSIGN_SYNC_TTL_MS,
  type CharacterView,
  CharacterError,
  registerCharacter,
  syncCharacter,
  toCharacterView,
} from "./characters";
import { SYSTEM_ACTOR, logEvent } from "./history";
import { prisma } from "./prisma";
import { raidLabel } from "./raids";
import { type EntryCut, belowLevelCut, belowPowerCut } from "./entryCut";
import { raidEntryCut } from "./raidRewards";
import {
  DEFAULT_PARTY_SIZE,
  NEW_SEAT,
  type PartySize,
  isPartySize,
  isValidPosition,
  isValidUndecidedPosition,
  nextSoloPosition,
  partiesFor,
  partyIndexOf,
  positionKind,
  positionLabel,
} from "./positions";
import { SLOT_ORDER, type SlotView, toSlotView } from "./slots";
import {
  MISSING_SYNERGY_WARNING,
  type PartySynergy,
  missingSynergy,
  partySynergies,
} from "./synergy";
import {
  TUESDAY,
  dayName,
  formatWeekLabel,
  getPlanningWeekStart,
  isEditableWeek,
  isUndecided,
  liveWeekForDay,
  previousWeek,
  toWeekParam,
} from "./week";

export class BoardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BoardError";
  }
}

export interface CellView {
  position: string;
  assignmentId: string | null;
  /** 자리 단위 리셋 제외 */
  pinned: boolean;
  character: CharacterView | null;
  createdByLabel: string | null;
  /**
   * 보고 있는 사람이 직접 넣은 자리인가.
   *
   * 남의 신청을 뺄 때만 한 번 확인하려고 쓴다. 판정을 클라이언트에 맡기면 "내 이름"을
   * 바꿔치기해 확인을 건너뛸 수 있으니 서버에서 정한다.
   */
  mine: boolean;
  /** 막지 않고 알리기만 하는 경고들 */
  warnings: string[];
}

export interface PartyView {
  /** 1파티 = 0 */
  index: number;
  cells: CellView[];
  /** 이 파티에 들어온 시너지. 시너지는 4인 파티 단위로 적용된다 */
  synergies: PartySynergy[];
}

/**
 * 미정 슬롯의 원정대 한 줄.
 *
 * 미정은 사람을 모으지 않고 원정대마다 따로 도는 레이드라 파티로 가르는 것이 뜻이 없다.
 * 대신 **누구의 원정대가 무엇을 도는지**가 읽혀야 한다. 한 슬롯에 여러 원정대가 섞여
 * 있으면 파티 격자로는 그게 안 보인다.
 */
export interface RosterLaneView {
  /** 줄을 가르는 키. 원정대가 없으면 사람, 사람도 없으면 하나로 모인다 */
  key: string;
  /** 자동완성이 아무것도 안 쳤을 때 이 원정대 캐릭터를 먼저 권한다(NameInput) */
  rosterId: string | null;
  /**
   * 원정대가 없는 줄을 가르는 값. 전원 고정이 이 줄만 집는 데 쓴다(setLanePinned).
   *
   * `rosterId`가 있으면 그쪽이 먼저다 — 한 사람이 계정을 여럿 가질 수 있어 사람으로
   * 집으면 옆 원정대까지 함께 꽂힌다.
   */
  memberId: string | null;
  /** 원정대 이름. 원정대가 없으면 `원정대 미지정`·`소속 없음` */
  label: string;
  /** 누구의 원정대인가. 소속이 없으면 null */
  owner: string | null;
  /** 보고 있는 사람의 원정대인가. 맨 위에 선다 */
  mine: boolean;
  /** 이 줄이 통째로 다음 주로 넘어가는가. 줄의 자리 핀이 모두 꽂혀 있으면 참이다 */
  pinned: boolean;
  cells: CellView[];
}

export interface BoardSlotView extends SlotView {
  /** 미정 슬롯은 빈 배열이다. 대신 `rosters`를 그린다 */
  parties: PartyView[];
  /** 미정 슬롯에서만 채워진다. 요일이 있는 슬롯은 null이다 */
  rosters: RosterLaneView[] | null;
  /** 채워진 자리 수. 미정은 한도가 없어 이 값만 뜻이 있다 */
  filled: number;
  /**
   * 이 레이드에 이번 주 이미 들어간 캐릭터 이름.
   *
   * 한 캐릭터는 같은 레이드를 난이도가 달라도 한 주에 한 번만 간다(CLAUDE.md 3.4-1).
   * 칸의 자동완성에서 미리 빼두면 경고가 뜰 편성을 애초에 만들지 않는다.
   */
  takenNames: string[];
  /**
   * 게임이 정한 입장 조건(최소 전투력). 표에 없으면 두 칸 모두 `null`이다(raidRewards.ts).
   *
   * 칸의 자동완성이 미달 캐릭터를 후보에서 빼는 데 쓴다. `takenNames`와 같은 이유로
   * 서버에서 미리 구해 싣는다 — 보상 표를 브라우저 번들에 딸려 보내지 않으려는 것이고,
   * 슬롯 하나에 숫자 둘이라 실어 보내는 값도 작다.
   *
   * **막는 값이 아니다.** 후보에서만 빠지고 직접 친 이름은 그대로 들어간다(3.4).
   */
  entryCut: EntryCut;
}

/** 한 캐릭터가 이번 주 같은 레이드에 앉은 자리. 중복 경고에 위치를 적으려고 모은다. */
interface RaidSeat {
  assignmentId: string;
  slotId: string;
  dayOfWeek: number;
  startTime: string;
  difficulty: string | null;
  position: string;
}

/**
 * 중복이 어디에 있는지 한 조각으로 적는다. "목 20:50 하드", "이 공대 딜러 2".
 *
 * 같은 공대 안이면 요일·시각이 지금 보는 칸과 같아 그것만으로는 어느 자리인지 알 수
 * 없다. 그때만 자리 이름을 적는다.
 */
function seatBrief(seat: RaidSeat, currentSlotId: string): string {
  if (seat.slotId === currentSlotId) {
    // 미정 자리는 이름이 없다(positions.ts). 같은 공대라는 것만 적는다.
    const label = positionLabel(seat.position);
    return label ? `이 공대 ${label}` : "이 공대";
  }
  // 미정 칸은 시각이 없다. 저장된 00:00을 적으면 없는 약속 시간이 생긴다(week.ts).
  const time = isUndecided(seat.dayOfWeek) ? "" : ` ${seat.startTime}`;
  return `${dayName(seat.dayOfWeek)}${time}${seat.difficulty ? ` ${seat.difficulty}` : ""}`;
}

const characterSelect = {
  id: true,
  name: true,
  className: true,
  title: true,
  itemLevel: true,
  combatPower: true,
  lopecScore: true,
  lopecCombatPower: true,
  lopecSyncedAt: true,
  serverName: true,
  imageUrl: true,
  classEngraving: true,
  arkPassive: true,
  engravings: true,
  arkGrid: true,
  skillSynergies: true,
  role: true,
  roleLocked: true,
  memberId: true,
  member: { select: { label: true } },
  rosterId: true,
  roster: { select: { label: true } },
  goldEarner: true,
  syncedAt: true,
  syncError: true,
} as const;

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

/**
 * 주간 인원 승계.
 *
 * 새 주차를 처음 열 때, 직전 주차 배정 중 **슬롯 전체가 고정(keepRoster)이거나
 * 자리가 고정(pinned)된 것**만 복사한다.
 *
 * `carriedWeek`로 슬롯마다 한 번만 수행한다. 이게 없으면 고정 인원을 지운 뒤
 * 새로고침할 때마다 되살아난다.
 *
 * 크론이 아니라 조회 시점에 처리하므로 별도 스케줄러가 필요 없고, 여러 요청이
 * 동시에 들어와도 (slotId, weekStart, position) 유니크 제약이 중복을 막는다.
 */
async function carryOver(instanceId: string, planningWeek: Date): Promise<void> {
  // 지난 주차를 들여다볼 때는 승계하지 않는다. 과거는 읽기 전용이다.
  if (planningWeek.getTime() !== getPlanningWeekStart().getTime()) return;

  /*
   * 화요일 무리는 주기가 달라 따로 돈다(week.ts).
   *
   * **화면 주차가 아니라 진행 중인 주차로 넣는다.** 30시간 창 안에는 이 화면이 이미
   * 다음 주차인데 화요일 공대는 아직 지난 주차에 살아 있다. 화면 주차로 넣으면 그
   * 살아 있는 공대 위로 고정 인원이 하루 일찍 복사된다. 창 안에서는 대상 주차의
   * carriedWeek가 이미 찍혀 있어 아무 일도 일어나지 않고, 수 06시에 값이 넘어가면서
   * 그때 한 번 돈다 — 원본이 굳은 뒤라야 복사한 결과가 뒤집히지 않는다.
   *
   * carriedWeek에는 그 무리가 쓰는 주차가 들어가므로 두 무리가 서로의 값을 덮지 않는다.
   */
  await carryOverGroup(instanceId, planningWeek, { not: TUESDAY }, "수~월·미정");
  await carryOverGroup(instanceId, liveWeekForDay(TUESDAY), TUESDAY, "화");
}

async function carryOverGroup(
  instanceId: string,
  weekStart: Date,
  dayOfWeek: number | { not: number },
  /** 기록에 남길 무리 이름. 두 무리가 서로 다른 날 비워진다(week.ts) */
  group: string,
): Promise<void> {
  const pending = await prisma.raidSlot.findMany({
    where: {
      instanceId,
      archivedAt: null,
      dayOfWeek,
      OR: [{ carriedWeek: null }, { carriedWeek: { not: weekStart } }],
    },
    select: { id: true, keepRoster: true },
  });
  if (pending.length === 0) return;

  const prev = previousWeek(weekStart);
  const source = await prisma.assignment.findMany({
    where: {
      weekStart: prev,
      slotId: { in: pending.map((s) => s.id) },
    },
    select: { slotId: true, position: true, characterId: true, pinned: true },
  });

  const keepAll = new Set(pending.filter((s) => s.keepRoster).map((s) => s.id));
  const rows = source
    .filter((a) => keepAll.has(a.slotId) || a.pinned)
    .map((a) => ({
      slotId: a.slotId,
      weekStart,
      position: a.position,
      characterId: a.characterId,
      // 핀은 한 번 꽂으면 계속 유지된다.
      pinned: a.pinned,
    }));

  if (rows.length > 0) {
    // 캐릭터가 그새 삭제됐으면 그 자리만 빠진다. 나머지는 그대로 들어간다.
    await prisma.assignment.createMany({ data: rows, skipDuplicates: true });
  }

  /*
   * 표시를 남기는 것과 기록을 남기는 것이 한 묶음이다.
   *
   * where에 같은 조건을 한 번 더 건다. 새 주차 첫 조회가 동시에 둘 들어오면 둘 다
   * pending을 채워 여기까지 오는데, 뒤에 온 쪽은 앞선 갱신이 커밋된 뒤 조건을 다시
   * 재는 순간 0줄이 되어 기록을 남기지 않는다. 없으면 같은 초기화가 두 줄로 선다.
   */
  const marked = await prisma.raidSlot.updateMany({
    where: {
      id: { in: pending.map((s) => s.id) },
      OR: [{ carriedWeek: null }, { carriedWeek: { not: weekStart } }],
    },
    data: { carriedWeek: weekStart },
  });
  if (marked.count === 0) return;

  /*
   * 주간 초기화를 기록에 남긴다.
   *
   * 초기화는 크론도 배치 삭제도 아니라 "새 주차의 배정만 읽는다"는 조회 규칙이다
   * (CLAUDE.md 2). 그래서 화 00시·수 06시 그 시각에는 아무 일도 일어나지 않고,
   * **새 주차가 된 뒤 누군가 처음 편성표를 열 때** 승계가 돈다. 이 줄의 시각은 그
   * 시점이지 경계 시각이 아니다. 어느 주차가 열렸는지는 문장에 적어 둔다.
   */
  await logEvent({
    instanceId,
    action: "week_reset",
    actorLabel: SYSTEM_ACTOR,
    weekStart,
    detail: {
      group,
      week: formatWeekLabel(weekStart),
      slots: marked.count,
      carried: rows.length,
    },
  });
}

export async function getBoard(
  instanceId: string,
  weekStart: Date,
  /** 지금 보고 있는 사람. 자기가 넣은 자리를 가려내는 데만 쓴다. */
  viewerLabel: string | null = null,
  /** 보고 있는 사람의 Member. 미정 슬롯에서 내 원정대를 맨 위로 올리는 데만 쓴다. */
  viewerMemberId: string | null = null,
): Promise<BoardSlotView[]> {
  await carryOver(instanceId, weekStart);

  /*
   * 한 화면이 한 주차다.
   *
   * 화요일 슬롯도 화면이 보고 있는 주차에서 읽는다. 예전에는 여기서 두 주차를 함께
   * 읽고 슬롯마다 제 것을 골랐는데, 그러면 30시간 창 안에 "다음 주 수~월 + 지난 주
   * 화요일"이라는 서로 다른 게임 주차가 한 화면에 섞였다. 아래 주간 제한 계산이
   * 그 두 주차를 한 주로 세어 정상 편성에 중복 경고를 붙이기도 했다.
   */
  const slots = await prisma.raidSlot.findMany({
    where: { instanceId, archivedAt: null },
    select: {
      ...slotSelect,
      assignments: {
        where: { weekStart },
        select: {
          id: true,
          position: true,
          pinned: true,
          createdByLabel: true,
          character: { select: characterSelect },
        },
      },
    },
    orderBy: SLOT_ORDER,
  });

  // 주간 제한은 하나뿐이고 **캐릭터마다** 걸린다.
  // **같은 레이드는 난이도가 달라도 한 번이다.** 하드를 갔으면 노말은 못 간다.
  // 그래서 raidName만 보고 난이도는 빼고 센다.
  //
  // 서로 다른 레이드는 몇 개를 가든 상관없고, 부캐를 바꿔 같은 레이드를 또 가는 것도
  // 정상이다. 사람(원정대) 단위로 세면 그 정상 편성에 경고가 붙는다.
  const characterRaidSeats = new Map<string, RaidSeat[]>();
  /** 레이드 이름 → 이번 주 그 레이드에 들어간 캐릭터 이름들 */
  const raidRoster = new Map<string, Set<string>>();
  for (const slot of slots) {
    const raid = slot.raidName.trim();
    for (const a of slot.assignments) {
      const key = `${a.character.id}::${raid}`;
      const seats = characterRaidSeats.get(key) ?? [];
      seats.push({
        assignmentId: a.id,
        slotId: slot.id,
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        difficulty: slot.difficulty,
        position: a.position,
      });
      characterRaidSeats.set(key, seats);

      const roster = raidRoster.get(raid) ?? new Set<string>();
      roster.add(a.character.name);
      raidRoster.set(raid, roster);
    }
  }

  const now = Date.now();

  return slots.map((slot) => {
    // 배정을 떼어내고 슬롯 필드만 넘긴다. 통째로 넘기면 원본 배정(Prisma Decimal이 든
    // 캐릭터 행)이 그대로 딸려 와 클라이언트 컴포넌트로 실려 간다.
    const { assignments, ...slotRow } = slot;
    const view = toSlotView(slotRow);

    const byPosition = new Map(assignments.map((a) => [a.position, a]));
    const undecided = isUndecided(view.dayOfWeek);
    const entryCut = raidEntryCut(view.raidName, view.difficulty);
    // 인원을 8에서 4로 줄이면 2파티 배정이 화면 밖에 남는다. 안 보이는 사람과 겹친다고
    // 하면 무엇을 빼야 하는지 알 수 없으므로 화면에 서는 자리만 견준다.
    const seated = assignments.filter((a) => isValidPosition(a.position, view.partySize));

    function toCell(position: string): CellView {
      const assignment = byPosition.get(position);
      if (!assignment) {
        return {
          position,
          assignmentId: null,
          pinned: false,
          character: null,
          createdByLabel: null,
          mine: false,
          warnings: [],
        };
      }

      const character = toCharacterView(assignment.character, now);
      const warnings: string[] = [];

      // 서폿 자리와 딜러 자리가 어긋나면 알린다. 막지는 않는다.
      //
      // 미정은 자리에 딜/폿이 없다. 원정대로 묶기 전의 배정이 `SUP1` 같은 이름을 달고
      // 남아 있어도 그 이름은 뜻을 잃었으니 따지지 않는다.
      if (!undecided && position.startsWith("SUP") && character.role !== "SUPPORT") {
        warnings.push("서폿 자리에 딜러 클래스");
      }
      if (!undecided && position.startsWith("DPS") && character.role === "SUPPORT") {
        warnings.push("딜러 자리에 서폿 클래스");
      }

      // 입장 조건(최소 전투력) 미달. **막지 않는다**(CLAUDE.md 3.4). 게임이 입장에서 다시 막으므로
      // 앱까지 막아 세울 이유가 없고, 그날까지 올려 오기로 하고 미리 자리를 잡아 두는
      // 일이 흔하다.
      //
      // 슬롯의 전투력 컷(3.4-2)과 다른 값이다. 그쪽은 공대장이 적어 둔 글이라
      // 무엇을 재는 숫자인지도 앱이 모르지만, 이것은 게임이 정한 입장 조건이라
      // 표(raidRewards.ts)에 있고 스펙과 곧바로 견줄 수 있다.
      //
      // 표에 없는 레이드·난이도와 스펙을 못 받아온 캐릭터는 그냥 지나간다.
      if (belowLevelCut(entryCut, character)) {
        // 템레벨은 이 앱 어디서도 세 자리마다 끊지 않는다(칸의 1752.50). 여기만 끊으면
        // 같은 줄의 두 숫자가 다른 표기가 된다.
        warnings.push(`레벨컷 ${entryCut.minLevel} 미달 (${character.itemLevel?.toFixed(2)})`);
      }
      if (belowPowerCut(entryCut, character)) {
        warnings.push(
          `전투력컷 ${entryCut.minCombatPower} 미달 (${character.combatPower?.toFixed(2)})`,
        );
      }

      const raid = view.raidName.trim();
      // 난이도가 달라도 중복이다.
      //
      // **어디와 겹치는지를 함께 적는다.** 겹치는 자리는 대개 다른 요일에 있어 지금
      // 열린 탭에 보이지 않는다. "같은 레이드에 중복"만 띄우면 눈앞의 다른 캐릭터를
      // 빼 보다가 경고가 그대로 남는 것을 보고 화면이 갱신되지 않았다고 읽게 된다.
      const elsewhere = (characterRaidSeats.get(`${character.id}::${raid}`) ?? []).filter(
        (seat) => seat.assignmentId !== assignment.id,
      );
      if (elsewhere.length > 0) {
        const where = elsewhere.map((seat) => seatBrief(seat, slot.id)).join(", ");
        warnings.push(`이 캐릭터가 이번 주 같은 레이드에 중복 (${where})`);
      }

      // 한 사람이 같은 공대에 캐릭터를 둘 이상 넣었다. 혼자서 둘을 동시에 몰 수 없다.
      //
      // 파티가 달라도 센다. 8인은 두 파티가 함께 들어가므로 옆 파티로 옮겨도 그대로다.
      // 미정은 각자 따로 도는 칸이라 여럿이 서는 것이 정상이다. 소속이 없는 캐릭터는
      // 누구 것인지 모르므로 지나간다. 같은 캐릭터가 겹친 것은 위의 중복 경고가 말한다.
      if (!undecided && character.memberId) {
        const siblings = seated
          .filter(
            (a) =>
              a.character.memberId === character.memberId && a.character.id !== character.id,
          )
          .map((a) => a.character.name);
        if (siblings.length > 0) {
          warnings.push(`같은 사람의 캐릭터가 이 공대에 중복 (${siblings.join(", ")})`);
        }
      }

      // 시너지 트라이포드를 안 찍었다. 막지 않고 알리기만 한다(CLAUDE.md 3.4).
      if (missingSynergy(character.className, character.role, character.skillSynergies)) {
        warnings.push(MISSING_SYNERGY_WARNING);
      }

      if (character.syncError) warnings.push(character.syncError);

      return {
        position,
        assignmentId: assignment.id,
        pinned: assignment.pinned,
        character,
        createdByLabel: assignment.createdByLabel,
        mine: viewerLabel !== null && assignment.createdByLabel === viewerLabel,
        warnings,
      };
    }

    const common = {
      takenNames: [...(raidRoster.get(view.raidName.trim()) ?? [])],
      entryCut,
    };

    if (undecided) {
      return {
        ...view,
        ...common,
        parties: [],
        rosters: rosterLanes(assignments.map((a) => toCell(a.position)), viewerMemberId),
        filled: assignments.length,
      };
    }

    // 시너지는 4인 파티 단위로 적용된다. 8인을 한 덩어리로 계산하면 실제와 어긋난다.
    // 4인 레이드는 파티가 하나뿐이다.
    const parties: PartyView[] = partiesFor(view.partySize).map((positions, index) => {
      const cells = positions.map(toCell);
      return {
        index,
        cells,
        synergies: partySynergies(
          cells.map((c) => ({
            className: c.character?.className ?? null,
            classEngraving: c.character?.classEngraving,
            role: c.character?.role,
            detected: c.character?.skillSynergies,
          })),
        ),
      };
    });

    return {
      ...view,
      ...common,
      parties,
      rosters: null,
      filled: parties.reduce(
        (sum, party) => sum + party.cells.filter((c) => c.character).length,
        0,
      ),
    };
  });
}

/** 슬롯에 서 있는 칸 전부. 파티로 그리든 원정대로 그리든 같은 목록이다. */
export function slotCells(slot: BoardSlotView): CellView[] {
  return slot.rosters
    ? slot.rosters.flatMap((lane) => lane.cells)
    : slot.parties.flatMap((party) => party.cells);
}

/**
 * 미정 슬롯의 칸을 원정대로 묶는다.
 *
 * | 순서 | 이유 |
 * |---|---|
 * | 내 원정대 | 칸을 여는 사람은 대개 자기 캐릭터를 넣는다(자동완성과 같은 이유) |
 * | 남의 원정대 (사람 → 원정대 이름순) | 한 사람의 계정 여럿이 흩어지지 않게 사람으로 먼저 모은다 |
 * | 원정대가 없는 칸 | 그 사람의 원정대 뒤. `원정대 미지정` |
 * | 소속이 없는 칸 | 맨 끝. 편성 칸에 남이 대신 쳐 넣은 캐릭터다 |
 *
 * 줄 안에서는 전투력 높은 순이다. 캐릭터 관리의 원정대 목록과 같은 순서라 같은 계정을
 * 두 화면에서 같은 모양으로 읽는다. 넣은 순서(자리 번호)는 지운 번호를 다시 쓰므로
 * 뜻이 없다(positions.ts).
 */
function rosterLanes(cells: CellView[], viewerMemberId: string | null): RosterLaneView[] {
  const lanes = new Map<string, RosterLaneView>();

  for (const cell of cells) {
    const character = cell.character;
    if (!character) continue;

    const key = character.rosterId ?? (character.memberId ? `member:${character.memberId}` : "none");
    let lane = lanes.get(key);
    if (!lane) {
      lane = {
        key,
        rosterId: character.rosterId,
        memberId: character.memberId,
        label:
          character.rosterLabel ?? (character.memberId ? "원정대 미지정" : "소속 없음"),
        owner: character.memberLabel,
        mine: viewerMemberId !== null && character.memberId === viewerMemberId,
        pinned: true,
        cells: [],
      };
      lanes.set(key, lane);
    }
    // 하나라도 빠져 있으면 "전원"이 아니다. 자리 핀과 토글이 갈리지 않게 여기서 센다.
    if (!cell.pinned) lane.pinned = false;
    lane.cells.push(cell);
  }

  const byPower = (a: CellView, b: CellView) =>
    (b.character?.combatPower ?? -1) - (a.character?.combatPower ?? -1) ||
    (b.character?.itemLevel ?? -1) - (a.character?.itemLevel ?? -1) ||
    (a.character?.name ?? "").localeCompare(b.character?.name ?? "", "ko");

  return [...lanes.values()]
    .sort(
      (a, b) =>
        Number(b.mine) - Number(a.mine) ||
        // 주인이 없는 줄(소속 없음)이 맨 끝이다. owner는 Member 이름이라 소속이 있으면 늘 있다.
        Number(a.owner === null) - Number(b.owner === null) ||
        (a.owner ?? "").localeCompare(b.owner ?? "", "ko") ||
        Number(a.rosterId === null) - Number(b.rosterId === null) ||
        a.label.localeCompare(b.label, "ko"),
    )
    .map((lane) => ({ ...lane, cells: lane.cells.sort(byPower) }));
}

async function requireSlot(instanceId: string, slotId: string) {
  const slot = await prisma.raidSlot.findFirst({
    where: { id: slotId, instanceId, archivedAt: null },
    select: {
      id: true,
      raidName: true,
      difficulty: true,
      partySize: true,
      keepRoster: true,
      dayOfWeek: true,
    },
  });
  if (!slot) throw new BoardError("슬롯을 찾을 수 없습니다");
  return {
    ...slot,
    // 기록에 남길 이름. 난이도까지 붙인다 — 같은 레이드의 노말과 하드가 요일표에
    // 나란히 서 있어, raidName만 남기면 이력에서 어느 쪽 얘기인지 갈리지 않는다.
    // 요일표 쪽(slots.ts)은 처음부터 이 이름으로 남기고 있었다.
    label: raidLabel(slot.raidName, slot.difficulty),
    partySize: (isPartySize(slot.partySize) ? slot.partySize : DEFAULT_PARTY_SIZE) as PartySize,
  };
}

/**
 * 고칠 수 있는 칸인지 확인한다. **주차만으로는 답이 안 나온다**(week.ts).
 *
 * 30시간 창 안에는 지난 주차의 화요일이 아직 열려 있고, 그 주차의 수~월은 이미
 * 굳어 있다. 그래서 슬롯의 요일을 함께 넘긴다. 부르는 쪽이 슬롯을 먼저 읽어야 하므로
 * 검사가 `requireSlot` 뒤로 온다.
 */
/**
 * 이 슬롯에 있는 자리인지. 미정은 파티가 아니라 번호 자리라 규칙이 따로다(positions.ts).
 *
 * 요일이 있는 슬롯에 `NEW`나 `SOLO3`이 오면 화면에 나오지 않는 유령 배정이 되고,
 * 4인 슬롯에 2파티 자리가 들어오는 것과 같은 문제다.
 */
function requireSeat(slot: { dayOfWeek: number; partySize: PartySize }, position: string) {
  const valid = isUndecided(slot.dayOfWeek)
    ? isValidUndecidedPosition(position)
    : isValidPosition(position, slot.partySize);
  if (!valid) throw new BoardError("잘못된 자리입니다");
}

/** 둘이 같은 번호를 동시에 집었다. 다시 고르면 된다. */
function isSeatConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * 미정 슬롯의 비어 있는 번호에 넣는다.
 *
 * 번호를 고르는 것과 넣는 것 사이에 남이 같은 번호를 넣으면 유니크 제약에 걸린다.
 * 그때는 다시 읽고 다음 번호로 간다. 잠금을 거는 것보다 싸고, 길드 규모에서 두 번째
 * 시도까지 가는 일도 드물다.
 */
async function createInFreeSeat(data: {
  slotId: string;
  weekStart: Date;
  characterId: string;
  createdByLabel: string | null;
}): Promise<string> {
  for (let attempt = 0; ; attempt += 1) {
    const taken = await prisma.assignment.findMany({
      where: { slotId: data.slotId, weekStart: data.weekStart },
      select: { position: true },
    });
    const position = nextSoloPosition(taken.map((a) => a.position));
    try {
      await prisma.assignment.create({ data: { ...data, position } });
      return position;
    } catch (error) {
      if (attempt < 3 && isSeatConflict(error)) continue;
      throw error;
    }
  }
}

function requireEditable(weekStart: Date, dayOfWeek: number) {
  if (isEditableWeek(weekStart, dayOfWeek)) return;
  throw new BoardError(
    dayOfWeek === TUESDAY
      ? "지난 주 화요일 편성은 고칠 수 없습니다"
      : "지난 주 편성은 고칠 수 없습니다",
  );
}

/**
 * 칸에 캐릭터를 넣는다. **이 앱의 주 입력 경로다.**
 *
 * 닉네임만 받아서, 등록돼 있으면 그 자리에서 스펙을 갱신하고 없으면 로아 API로 조회해
 * 등록까지 한 번에 처리한다. 시트에서 칸에 닉네임을 치던 것과 같은 동작이라
 * "먼저 캐릭터를 등록하고 그다음 배치"라는 단계를 사용자가 겪지 않는다.
 */
export async function assignByName(params: {
  instanceId: string;
  slotId: string;
  weekStart: Date;
  position: string;
  characterName: string;
  actorLabel?: string | null;
}): Promise<{ character: CharacterView; created: boolean }> {
  const { instanceId, slotId, weekStart, position, actorLabel } = params;
  const name = params.characterName.trim();
  if (!name) throw new BoardError("캐릭터 닉네임을 입력해 주세요");

  const slot = await requireSlot(instanceId, slotId);
  requireEditable(weekStart, slot.dayOfWeek);
  requireSeat(slot, position);

  const existing = await prisma.character.findFirst({
    where: { instanceId, name: { equals: name, mode: "insensitive" } },
    select: characterSelect,
  });

  let character: CharacterView;
  let created = false;
  if (existing) {
    /*
     * **넣는 김에 스펙도 다시 받아온다.**
     *
     * 칸에 이름을 치는 순간이 그 캐릭터를 실제로 보는 시점이라, 여기서 굳은 값을 그대로
     * 쓰면 어제 바꾼 각인·템레벨이 그대로 서서 편성의 근거가 되지 못한다. 화면이 열릴 때
     * 도는 자동 갱신(AutoSync)은 6시간짜리라 방금 바뀐 것을 잡지 못한다.
     *
     * 몇 분 안에 다시 넣는 것은 건너뛴다(ASSIGN_SYNC_TTL_MS). 자리를 옮기고 되돌리는
     * 일이 흔한데 armory는 접속을 끊을 때 굳는 값이라 그새 새로워지지 않는다.
     *
     * 조회에 실패해도 배치는 그대로 간다. syncCharacter가 던지지 않고 syncError만
     * 남기며 **기존 스펙을 지우지 않는다**(CLAUDE.md 3.2).
     */
    character = await syncCharacter(instanceId, existing.id, {
      maxAgeMs: ASSIGN_SYNC_TTL_MS,
    });
  } else {
    try {
      character = await registerCharacter(instanceId, name);
      created = true;
    } catch (error) {
      if (error instanceof CharacterError) throw new BoardError(error.message);
      throw error;
    }
  }

  if (position === NEW_SEAT) {
    /*
     * 미정 슬롯에 새로 넣는다. 번호는 여기서 고른다.
     *
     * **이미 이 공대에 있는 캐릭터면 줄을 하나 더 만들지 않는다.** 파티 칸에서는 자리가
     * 여덟뿐이라 같은 이름이 둘 서도 눈에 걸리지만, 한도가 없는 줄에서는 원정대 줄에
     * 같은 카드가 조용히 하나 더 붙는다. 막는 것이 아니라 이미 된 일이다 — 배치는
     * 그대로 있고 기록도 남기지 않는다.
     */
    const already = await prisma.assignment.findFirst({
      where: { slotId, weekStart, characterId: character.id },
      select: { id: true },
    });
    if (already) return { character, created };

    const seat = await createInFreeSeat({
      slotId,
      weekStart,
      characterId: character.id,
      createdByLabel: actorLabel ?? null,
    });
    await prisma.changeLog.create({
      data: {
        instanceId,
        weekStart,
        slotId,
        actorLabel: actorLabel ?? null,
        action: "assign",
        detail: { position: seat, character: character.name, raid: slot.label },
      },
    });
    return { character, created };
  }

  // 서폿은 파티의 폿 자리로 보낸다. 딜 칸에 이름을 쳐 넣어도 자리를 다시 옮길 일이
  // 없게 하기 위한 것이고, 폿 자리가 이미 차 있으면 친 자리에 그대로 둔다(경고만 뜬다).
  // 미정은 딜/폿 자리가 없어 옮길 곳이 없다.
  let seat = position;
  if (
    !isUndecided(slot.dayOfWeek) &&
    character.role === "SUPPORT" &&
    positionKind(position) === "DPS"
  ) {
    const supSeat = partiesFor(slot.partySize)[partyIndexOf(position)]?.find(
      (p) => positionKind(p) === "SUP",
    );
    if (supSeat) {
      const taken = await prisma.assignment.findUnique({
        where: { slotId_weekStart_position: { slotId, weekStart, position: supSeat } },
        select: { characterId: true },
      });
      if (!taken || taken.characterId === character.id) seat = supSeat;
    }
  }

  // 다른 캐릭터로 갈아 끼우면 앞사람이 숙제 화면에서 정한 값은 뜻을 잃는다.
  // 같은 이름을 다시 넣은 것이면 그대로 둔다.
  await prisma.assignment.updateMany({
    where: { slotId, weekStart, position: seat, characterId: { not: character.id } },
    data: { homeworkOrder: null, homeworkDone: false },
  });

  await prisma.assignment.upsert({
    where: { slotId_weekStart_position: { slotId, weekStart, position: seat } },
    update: { characterId: character.id, createdByLabel: actorLabel ?? null },
    create: {
      slotId,
      weekStart,
      position: seat,
      characterId: character.id,
      createdByLabel: actorLabel ?? null,
    },
  });

  await prisma.changeLog.create({
    data: {
      instanceId,
      weekStart,
      slotId,
      actorLabel: actorLabel ?? null,
      action: "assign",
      detail: { position: seat, character: character.name, raid: slot.label },
    },
  });

  return { character, created };
}

export async function unassign(params: {
  instanceId: string;
  slotId: string;
  weekStart: Date;
  position: string;
  actorLabel?: string | null;
}): Promise<void> {
  const { instanceId, slotId, weekStart, position, actorLabel } = params;
  const slot = await requireSlot(instanceId, slotId);
  requireEditable(weekStart, slot.dayOfWeek);

  const removed = await prisma.assignment.findUnique({
    where: { slotId_weekStart_position: { slotId, weekStart, position } },
    select: { character: { select: { name: true } } },
  });
  if (!removed) return;

  await prisma.assignment.delete({
    where: { slotId_weekStart_position: { slotId, weekStart, position } },
  });

  await prisma.changeLog.create({
    data: {
      instanceId,
      weekStart,
      slotId,
      actorLabel: actorLabel ?? null,
      action: "unassign",
      detail: { position, character: removed.character.name, raid: slot.label },
    },
  });
}

/**
 * 카드를 다른 자리로 옮긴다. 드래그로 자리를 바꾸는 경로다.
 *
 * 받는 자리가 비어 있으면 그냥 옮기고, 차 있으면 **맞바꾼다.** 편성을 짤 때는
 * "이 둘의 자리를 바꾸고 싶다"가 대부분이라 밀어내고 지우는 것보다 낫다.
 *
 * (slotId, weekStart, position) 유니크 제약 때문에 맞바꾸는 중간에 두 행이 같은 자리를
 * 가리키는 순간이 생기면 안 된다. 한쪽을 임시 자리로 잠깐 비켜두고 트랜잭션으로 묶는다.
 */
export async function moveAssignment(params: {
  instanceId: string;
  weekStart: Date;
  from: { slotId: string; position: string };
  to: { slotId: string; position: string };
  actorLabel?: string | null;
}): Promise<void> {
  const { instanceId, weekStart, from, actorLabel } = params;
  let to = params.to;
  if (from.slotId === to.slotId && from.position === to.position) return;
  // 같은 미정 공대 안에서 "빈 자리"로 옮기는 것은 아무 일도 아니다. 줄은 원정대가 정한다.
  if (from.slotId === to.slotId && to.position === NEW_SEAT) return;

  const fromSlot = await requireSlot(instanceId, from.slotId);
  const toSlot = await requireSlot(instanceId, to.slotId);
  /*
   * 양쪽을 따로 검사한다. **한 화면 안에서도 잠금이 갈린다.**
   *
   * 30시간 창 안의 지난 주 화면에서는 화요일만 열려 있으므로, 거기서 화요일 카드를
   * 수요일 칸으로 끌면 받는 쪽이 굳은 자리다. 출발지만 보면 그게 통과한다.
   */
  requireEditable(weekStart, fromSlot.dayOfWeek);
  requireEditable(weekStart, toSlot.dayOfWeek);
  // 같은 미정 공대 안에서 맞바꿔도 번호만 바뀌고 화면은 그대로다. 기록만 한 줄 늘어난다.
  if (from.slotId === to.slotId && isUndecided(fromSlot.dayOfWeek)) return;
  // 자리 이름이 유효한지는 슬롯마다 다르다. 8인에서 4인으로 옮길 때 2파티 자리는 없다.
  // 끌어온 쪽이 "빈 자리"일 수는 없다 — 비어 있으면 끌 것이 없다.
  if (from.position === NEW_SEAT) throw new BoardError("잘못된 자리입니다");
  requireSeat(fromSlot, from.position);
  requireSeat(toSlot, to.position);

  // 미정 공대의 빈 자리로 놓았다. 번호를 여기서 고른다(createInFreeSeat와 같은 이유).
  // 트랜잭션 안에서 남이 같은 번호를 집으면 유니크에 걸려 통째로 되돌아간다.
  if (to.position === NEW_SEAT) {
    const taken = await prisma.assignment.findMany({
      where: { slotId: to.slotId, weekStart },
      select: { position: true },
    });
    to = { slotId: to.slotId, position: nextSoloPosition(taken.map((a) => a.position)) };
  }

  const moved = await prisma.$transaction(async (tx) => {
    const source = await tx.assignment.findUnique({
      where: {
        slotId_weekStart_position: {
          slotId: from.slotId,
          weekStart,
          position: from.position,
        },
      },
      select: { id: true, character: { select: { name: true } } },
    });
    if (!source) throw new BoardError("옮길 캐릭터가 없습니다");

    const target = await tx.assignment.findUnique({
      where: {
        slotId_weekStart_position: {
          slotId: to.slotId,
          weekStart,
          position: to.position,
        },
      },
      select: { id: true },
    });

    if (target) {
      // 자리 이름은 자유 문자열이라 겹치지 않을 임시값을 쓸 수 있다.
      await tx.assignment.update({
        where: { id: source.id },
        data: { position: `MOVING:${source.id}` },
      });
      await tx.assignment.update({
        where: { id: target.id },
        data: { slotId: from.slotId, weekStart, position: from.position },
      });
    }

    await tx.assignment.update({
      where: { id: source.id },
      data: { slotId: to.slotId, weekStart, position: to.position },
    });

    return { name: source.character.name, swapped: Boolean(target) };
  }).catch((error: unknown) => {
    if (isSeatConflict(error)) {
      throw new BoardError("다른 사람이 같은 자리에 먼저 넣었습니다. 다시 옮겨 주세요");
    }
    throw error;
  });

  await prisma.changeLog.create({
    data: {
      instanceId,
      weekStart,
      slotId: to.slotId,
      actorLabel: actorLabel ?? null,
      action: moved.swapped ? "swap" : "move",
      detail: {
        character: moved.name,
        from: { raid: fromSlot.label, position: from.position },
        to: { raid: toSlot.label, position: to.position },
      },
    },
  });
}

/** 자리 단위 고정. 이 자리만 다음 주로 넘어간다. */
export async function setPinned(params: {
  instanceId: string;
  slotId: string;
  weekStart: Date;
  position: string;
  pinned: boolean;
  actorLabel?: string | null;
}): Promise<void> {
  const { instanceId, slotId, weekStart, position, pinned, actorLabel } = params;
  const slot = await requireSlot(instanceId, slotId);
  requireEditable(weekStart, slot.dayOfWeek);

  await prisma.assignment.update({
    where: { slotId_weekStart_position: { slotId, weekStart, position } },
    data: { pinned },
  });

  /*
   * 한 자리라도 풀리면 "전원 고정"이 아니다.
   *
   * 토글만 켜져 있고 실제로는 일곱만 넘어가는 상태를 두면, 다음 주에 한 자리가 왜
   * 비었는지 아무도 설명하지 못한다. 나머지 핀은 그대로 둔다. 방금 한 일은 "한 명을
   * 뺀 것"이지 "고정을 전부 푼 것"이 아니다.
   */
  if (!pinned && slot.keepRoster) {
    await prisma.raidSlot.updateMany({
      where: { id: slotId, instanceId },
      data: { keepRoster: false },
    });
  }

  await prisma.changeLog.create({
    data: {
      instanceId,
      weekStart,
      slotId,
      actorLabel: actorLabel ?? null,
      action: "pin",
      detail: { position, pinned, raid: slot.label },
    },
  });
}

/**
 * 원정대 단위 고정. **미정 슬롯의 전원 고정이다.**
 *
 * 요일이 있는 슬롯은 슬롯 하나가 곧 한 공대라 전원 고정도 슬롯에 붙는다
 * (`RaidSlot.keepRoster`). 미정은 한 슬롯에 **여러 원정대가 각자 도는 레이드**라
 * 그 단위가 맞지 않는다 — 슬롯으로 켜면 남의 원정대까지 함께 꽂히고, 내 원정대만
 * 매주 들고 가려는데 그럴 방법이 없다.
 *
 * **새 칸을 만들지 않고 자리 핀을 그대로 쓴다.** 줄에 서 있는 자리 전부를 꽂고 뺀다.
 * 저장하는 값이 하나뿐이라 토글과 칸 표시가 어긋날 수 없고, 승계도 이미 자리 핀을
 * 보고 있어(carryOver) 손댈 것이 없다. "이 줄이 켜졌나"는 자리 핀에서 읽는다
 * (RosterLaneView.pinned).
 *
 * 나중에 이 줄에 한 명을 더 넣으면 그 자리는 안 꽂힌 채로 들어와 토글이 저절로
 * 꺼진다. 자리 하나를 풀면 전원 고정이 꺼지는 것과 같은 이야기다(setPinned).
 */
export async function setLanePinned(params: {
  instanceId: string;
  slotId: string;
  weekStart: Date;
  /** 줄의 원정대. 없으면 `memberId`로 가른다 */
  rosterId: string | null;
  /** 원정대가 없는 줄의 주인. 둘 다 없으면 소속 없는 줄이다 */
  memberId: string | null;
  pinned: boolean;
  actorLabel?: string | null;
}): Promise<void> {
  const { instanceId, slotId, weekStart, rosterId, memberId, pinned, actorLabel } = params;
  const slot = await requireSlot(instanceId, slotId);
  requireEditable(weekStart, slot.dayOfWeek);

  /*
   * 줄을 고르는 조건은 화면이 줄을 가르는 규칙 그대로다(rosterLanes).
   *
   * 원정대가 있으면 그것만 본다. 사람까지 함께 보면 소속이 아직 안 붙은 캐릭터가
   * 같은 사람 것이라는 이유로 남의 줄에서 함께 꽂힌다.
   */
  const character = rosterId ? { rosterId } : { rosterId: null, memberId };

  const result = await prisma.assignment.updateMany({
    where: { slotId, weekStart, character },
    data: { pinned },
  });
  if (result.count === 0) return;

  /*
   * 한 줄이라도 풀리면 슬롯의 "전원 고정"도 아니다(setPinned와 같은 이유).
   *
   * 미정 슬롯에는 그 토글을 내걸지 않지만, 요일을 미정으로 옮기기 전에 켜 둔 값이
   * 남아 있을 수 있다. 그대로 두면 방금 푼 줄이 승계에서 되살아나 푼 사람이 왜
   * 안 풀렸는지 알 길이 없다.
   */
  if (!pinned && slot.keepRoster) {
    await prisma.raidSlot.updateMany({
      where: { id: slotId, instanceId },
      data: { keepRoster: false },
    });
  }

  await prisma.changeLog.create({
    data: {
      instanceId,
      weekStart,
      slotId,
      actorLabel: actorLabel ?? null,
      action: "lane_pin",
      detail: { pinned, count: result.count, raid: slot.label },
    },
  });
}

/** 고정 현황 화면에서 쓰는 목록. 핀이 방치되는 것을 막는 유일한 수단이다. */
export interface PinnedEntry {
  slotId: string;
  /**
   * 이름과 난이도를 붙이지 않고 따로 준다.
   *
   * 화면이 난이도를 색 뱃지로 세우기 때문이다(raids.ts). 붙여 놓으면 화면에서 다시
   * 갈라야 하는데, 자유 입력이라 이름에 공백이 들어 있어 되돌릴 방법이 없다.
   */
  raidName: string;
  difficulty: string | null;
  dayOfWeek: number;
  startTime: string;
  keepRoster: boolean;
  position: string | null;
  characterName: string | null;
  /**
   * 이 자리가 실제로 놓인 주차(`?week=`). 풀어주는 버튼이 그대로 되넘긴다.
   *
   * 화면 하나가 아니라 **요일마다 다르다**. 30시간 창 안의 화요일 자리는 지난 주차에
   * 있어서, 지금 채우는 주차를 넘기면 다음 주 빈 칸을 푸는 셈이 된다.
   */
  week: string;
}

/**
 * 지금 걸려 있는 고정을 모은다.
 *
 * **진행 중인 편성을 본다**(`liveWeekForDay`). 여기 있는 자리가 다음 초기화에서
 * 살아남을 자리이므로, 화요일은 화면이 이미 다음 주차를 펴고 있어도 아직 진행 중인
 * 그 주차를 봐야 한다.
 */
export async function listPinned(instanceId: string): Promise<PinnedEntry[]> {
  const planningWeek = liveWeekForDay(0);
  const tuesdayWeek = liveWeekForDay(TUESDAY);
  const weeks = planningWeek.getTime() === tuesdayWeek.getTime()
    ? [planningWeek]
    : [planningWeek, tuesdayWeek];

  const slots = await prisma.raidSlot.findMany({
    where: {
      instanceId,
      archivedAt: null,
      OR: [
        { keepRoster: true },
        { assignments: { some: { weekStart: { in: weeks }, pinned: true } } },
      ],
    },
    select: {
      id: true,
      dayOfWeek: true,
      startTime: true,
      raidName: true,
      difficulty: true,
      keepRoster: true,
      assignments: {
        where: { weekStart: { in: weeks }, pinned: true },
        select: { weekStart: true, position: true, character: { select: { name: true } } },
      },
    },
    orderBy: SLOT_ORDER,
  });

  const entries: PinnedEntry[] = [];
  for (const slot of slots) {
    const mine = slot.dayOfWeek === TUESDAY ? tuesdayWeek : planningWeek;
    const week = toWeekParam(mine);
    if (slot.keepRoster) {
      entries.push({
        slotId: slot.id,
        raidName: slot.raidName,
        difficulty: slot.difficulty,
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        keepRoster: true,
        position: null,
        characterName: null,
        week,
      });
    }
    for (const a of slot.assignments) {
      if (a.weekStart.getTime() !== mine.getTime()) continue;
      entries.push({
        slotId: slot.id,
        raidName: slot.raidName,
        difficulty: slot.difficulty,
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        keepRoster: false,
        position: a.position,
        characterName: a.character.name,
        week,
      });
    }
  }
  return entries;
}
