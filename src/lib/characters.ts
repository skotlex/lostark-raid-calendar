import "server-only";

import { Prisma } from "@/generated/prisma/client";

import type { ArkGridData, ArkPassiveData, EngravingData, SkillSynergy } from "./armory";
import { type CharacterSpec, enlightenmentNames, stripTags, toCharacterSpec } from "./armory";
import { summarizeArkGrid } from "./arkGridCores";
import { pickClassEngraving } from "./classEngravings";
import { type LopecSnapshot, type ScoreLag, fetchLopec, scoreLag } from "./lopec";
import { LostArkError, fetchArmory, fetchSiblings } from "./lostark";
import { SYSTEM_ACTOR, logEvent } from "./history";
import { findOwnerByCharacterName } from "./members";
import { prisma } from "./prisma";
import { type Role, resolveRole } from "./synergy";

/** 이 시간이 지난 캐릭터만 다시 조회한다. 분당 100회 한도를 아끼기 위한 캐시다. */
export const SYNC_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * 편성 칸에 넣을 때 쓰는 짧은 캐시(`board.ts`의 `assignByName`).
 *
 * **칸에 이름을 치는 순간이 그 캐릭터를 실제로 보는 시점이다.** 6시간짜리 캐시로는
 * 어제 바꾼 각인이 그대로 서 있어, 편성을 짜면서 보는 숫자가 편성의 근거가 되지 못한다.
 *
 * 그렇다고 매번 부르지는 않는다. 자리를 옮기고 다시 넣는 일이 몇 초 사이에 흔한데,
 * **로아 armory는 캐릭터가 접속을 끊을 때 굳는 값**이라 분 단위로 다시 물어봐야
 * 새로워지지 않는다. 분당 100회 한도만 축낸다(CLAUDE.md 3.2).
 */
export const ASSIGN_SYNC_TTL_MS = 5 * 60 * 1000;

/**
 * 화면에 넘기는 캐릭터 형태.
 *
 * Prisma의 Decimal과 JsonValue는 클라이언트 컴포넌트로 그대로 넘길 수 없다.
 * 여기서 평범한 숫자와 객체로 바꾼다.
 */
export interface CharacterView {
  id: string;
  name: string;
  className: string | null;
  /** 칭호. 없는 캐릭터도 있다 */
  title: string | null;
  itemLevel: number | null;
  combatPower: number | null;
  /** 로펙 점수. 로펙이 막혔거나 아직 한 번도 못 받았으면 null이다 */
  lopecScore: number | null;
  /**
   * 그 점수가 지금 스펙과 다른 순간의 값인가. 성하면 null이다.
   *
   * `behind`면 로펙이 옛 스펙으로 잰 것이라 **로펙에서 갱신을 누르면 풀린다.**
   * `missed`면 우리가 못 받아온 것이다(lopec.ts의 scoreLag).
   */
  lopecLag: ScoreLag | null;
  serverName: string | null;
  imageUrl: string | null;
  classEngraving: string | null;
  arkGridSummary: string | null;
  arkPassive: ArkPassiveData | null;
  engravings: EngravingData | null;
  arkGrid: ArkGridData | null;
  /**
   * 스킬 트라이포드에서 읽은 시너지.
   *
   * null이면 스킬을 아직 받아본 적이 없다는 뜻이고 클래스 표로 떨어진다.
   * 빈 배열이면 받아봤는데 시너지 트라이포드를 안 찍은 것이다.
   */
  skillSynergies: SkillSynergy[] | null;
  role: "DPS" | "SUPPORT";
  roleLocked: boolean;
  memberId: string | null;
  memberLabel: string | null;
  rosterId: string | null;
  rosterLabel: string | null;
  /** 주간 골드를 받는 캐릭터인가. null이면 자동 판정(goldEarners.ts) */
  goldEarner: boolean | null;
  syncedAt: string | null;
  syncError: string | null;
  /** 다시 조회할 때가 됐는지. 화면이 열릴 때 자동 갱신 대상을 세는 데 쓴다 */
  stale: boolean;
}

type CharacterRow = {
  id: string;
  name: string;
  className: string | null;
  title: string | null;
  itemLevel: unknown;
  combatPower: unknown;
  lopecScore: unknown;
  lopecCombatPower: unknown;
  lopecSyncedAt: Date | null;
  serverName: string | null;
  imageUrl: string | null;
  classEngraving: string | null;
  arkPassive: unknown;
  engravings: unknown;
  arkGrid: unknown;
  skillSynergies: unknown;
  role: string;
  roleLocked: boolean;
  memberId: string | null;
  member: { label: string } | null;
  rosterId: string | null;
  roster: { label: string } | null;
  goldEarner: boolean | null;
  syncedAt: Date | null;
  syncError: string | null;
};

/**
 * 정규화 결과를 Prisma의 Json 컬럼에 넣을 형태로 바꾼다.
 * 값이 없으면 `DbNull`로 명시해 이전 값이 남지 않게 한다. `undefined`를 넘기면
 * "이 필드는 건드리지 않는다"는 뜻이 되어 낡은 데이터가 살아남는다.
 */
function toJson(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (value === null || value === undefined) return Prisma.DbNull;
  return value as Prisma.InputJsonValue;
}

/** Prisma Decimal은 객체다. toString을 거쳐야 정밀도가 유지된다. */
function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value.toString());
  return Number.isFinite(n) ? n : null;
}

export function toCharacterView(row: CharacterRow, now = Date.now()): CharacterView {
  const arkGrid = (row.arkGrid as ArkGridData | null) ?? null;
  return {
    id: row.id,
    name: row.name,
    className: row.className,
    /*
     * 태그를 한 번 더 벗긴다.
     *
     * 정규화(armory.ts)에서 이미 벗기지만 저장된 값은 조회 시점 형식으로 굳어 있어
     * 전체 갱신 전까지는 `<img src='emoticon_…'>심연의 군주`가 그대로 남는다.
     * 읽는 쪽에서 받아내지 않으면 그 사이 칸에 태그가 글자로 찍힌다(CLAUDE.md 8).
     */
    title: stripTags(row.title),
    itemLevel: toNumber(row.itemLevel),
    combatPower: toNumber(row.combatPower),
    lopecScore: toNumber(row.lopecScore),
    lopecLag: lopecLag(row),
    serverName: row.serverName,
    imageUrl: row.imageUrl,
    classEngraving: row.classEngraving,
    arkGridSummary: summarizeArkGrid(arkGrid),
    arkPassive: (row.arkPassive as ArkPassiveData | null) ?? null,
    engravings: (row.engravings as EngravingData | null) ?? null,
    arkGrid,
    skillSynergies: (row.skillSynergies as SkillSynergy[] | null) ?? null,
    role: row.role === "SUPPORT" ? "SUPPORT" : "DPS",
    roleLocked: row.roleLocked,
    memberId: row.memberId,
    memberLabel: row.member?.label ?? null,
    rosterId: row.rosterId,
    rosterLabel: row.roster?.label ?? null,
    goldEarner: row.goldEarner,
    syncedAt: row.syncedAt?.toISOString() ?? null,
    syncError: row.syncError,
    stale: !row.syncedAt || now - row.syncedAt.getTime() > SYNC_TTL_MS,
  };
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

export async function listCharacters(instanceId: string): Promise<CharacterView[]> {
  const rows = await prisma.character.findMany({
    where: { instanceId },
    select: characterSelect,
    // 골드 지정 화면과 같은 순서다(goldEarners.ts의 byGoldPriority). 스펙을 모르면 뒤로 보낸다.
    orderBy: [
      { combatPower: { sort: "desc", nulls: "last" } },
      { itemLevel: { sort: "desc", nulls: "last" } },
      { name: "asc" },
    ],
  });
  const now = Date.now();
  return rows.map((row) => toCharacterView(row, now));
}

/** 사람 단위 묶음. 중복 참여 경고와 화면 그룹핑에 쓴다. */
async function resolveMemberId(
  instanceId: string,
  memberLabel: string | null | undefined,
): Promise<string | null> {
  const label = memberLabel?.trim();
  if (!label) return null;
  const member = await prisma.member.upsert({
    where: { instanceId_label: { instanceId, label } },
    update: {},
    create: { instanceId, label },
  });
  return member.id;
}

/**
 * 직업 각인은 아크패시브 제목이나 아크그리드 코어의 발동 조건에서 나온다(armory.ts).
 * 둘 다 비었을 때만 이름표로 보완한다.
 */
function specRole(spec: CharacterSpec) {
  // 딜 발키리·딜 바드는 클래스만으로 가릴 수 없다.
  // 직업 각인을 보고, 모르면 습득한 깨달음 패시브에서 찾는다.
  return resolveRole(
    spec.className,
    (spec.arkPassive?.nodes ?? []).map((n) => n.name),
    resolveClassEngraving(spec),
  );
}

/**
 * 저장할 시너지 목록.
 *
 * **서포터만 아크패시브 노드를 함께 읽는다.** 서포터의 시너지는 트라이포드가 아니라
 * 직업 각인 노드가 통째로 들고 있어(도화가 먹물 낙인, 발키리 빛의 흔적), 트라이포드만
 * 보면 늘 빈손으로 나온다. 딜러는 트라이포드가 답이라 노드를 섞지 않는다 — 깨달음
 * 노드에는 자버프 문장이 길게 섞여 있어 잘못 읽을 여지만 늘어난다.
 *
 * 같은 종류가 양쪽에 다 있으면 트라이포드가 이긴다. 실제로 찍은 것이기 때문이다.
 *
 * **스킬을 아예 못 받았으면 null이다.** 서포터라도 노드만으로 채우지 않는다 — 그러면
 * "받아봤다"는 뜻의 값이 되어, 노드에 없는 종류가 안 찍은 것으로 굳는다.
 */
function specSynergies(spec: CharacterSpec, role: Role): SkillSynergy[] | null {
  const tripod = spec.skillSynergies;
  if (tripod === null) return null;
  if (role !== "SUPPORT") return tripod;

  const fromTripod = new Set(tripod.map((s) => s.kind));
  return [...tripod, ...spec.arkPassiveSynergies.filter((s) => !fromTripod.has(s.kind))];
}

/**
 * 저장할 때 시너지 칸에 넣을 것.
 *
 * **모를 때는 칸을 건드리지 않는다.** 응답에서 `ArmorySkills`가 빠지는 일이 있는데,
 * 그때 빈 배열로 덮으면 멀쩡히 찍고 온 캐릭터에 "트라이포드를 안 찍었다" 경고가 선다.
 * 조회 실패가 기존 스펙을 지우지 않는 것과 같은 태도다(CLAUDE.md 3.2).
 */
function synergyPatch(spec: CharacterSpec, role: Role) {
  const synergies = specSynergies(spec, role);
  // 빈 배열은 그대로 넣는다. null과 뜻이 다르다(schema.prisma 참조).
  return synergies === null
    ? {}
    : { skillSynergies: synergies as unknown as Prisma.InputJsonValue };
}

/**
 * 저장할 때 로펙 점수 칸에 넣을 것.
 *
 * **못 받았으면 칸을 건드리지 않는다.** 로펙은 공식 API가 아니라 언제든 막힐 수 있는데,
 * 그때 null로 덮으면 멀쩡히 점수가 서 있던 캐릭터가 갑자기 빈칸이 된다. 로아가 아니라
 * 로펙이 죽은 것뿐이라 옛 점수를 지울 이유가 없다.
 *
 * 시너지 칸과 같은 태도이고(`synergyPatch`), 거슬러 올라가면 조회 실패가 기존 스펙을
 * 지우지 않는다는 규칙이다(CLAUDE.md 3.2).
 */
function lopecPatch(snapshot: LopecSnapshot | null) {
  if (!snapshot) return {};
  return {
    lopecScore: snapshot.score,
    // 못 읽었으면 null로 덮는다. 옛 전투력을 남겨두면 이번 점수를 엉뚱한 값과 견준다.
    lopecCombatPower: snapshot.combatPower,
    lopecSyncedAt: new Date(),
  };
}

/**
 * 저장된 로펙 점수가 지금 스펙과 다른 순간의 값인가. 규칙은 `lopec.ts`의 `scoreLag`이고
 * 여기서는 2순위가 쓸 기준만 준다.
 *
 * **한 번 늦은 것으로는 세우지 않는다.** 자리를 옮기느라 5분 캐시로 다시 조회하는 일이
 * 흔해서(`ASSIGN_SYNC_TTL_MS`) 그때 로펙이 한 번 타임아웃 나면 몇 분짜리 간격이 생긴다.
 * 스펙을 다시 받는 주기를 넘겼을 때만 센다.
 */
export function lopecLag(row: {
  lopecScore: unknown;
  combatPower: unknown;
  lopecCombatPower: unknown;
  syncedAt: Date | null;
  lopecSyncedAt: Date | null;
}): ScoreLag | null {
  return scoreLag(
    toNumber(row.lopecScore),
    toNumber(row.combatPower),
    toNumber(row.lopecCombatPower),
    row.syncedAt,
    row.lopecSyncedAt,
    SYNC_TTL_MS,
  );
}

function resolveClassEngraving(spec: CharacterSpec): string | null {
  return (
    spec.classEngraving ??
    pickClassEngraving(spec.className, enlightenmentNames(spec.arkPassive))
  );
}

export class CharacterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CharacterError";
  }
}

/**
 * 닉네임으로 캐릭터를 등록한다.
 *
 * 조회에 실패하면 **행을 만들지 않고** 에러를 던진다. 오타로 만든 빈 캐릭터가
 * 목록에 쌓이는 것을 막는다. 이미 있는 캐릭터면 최신 정보로 갱신한다.
 */
export async function registerCharacter(
  instanceId: string,
  rawName: string,
  memberLabel?: string | null,
): Promise<CharacterView> {
  const name = rawName.trim();
  if (!name) throw new CharacterError("캐릭터 닉네임을 입력해 주세요");

  /*
   * 로펙은 로아와 나란히 보낸다. 호스트가 달라 한도를 나눠 쓰지 않고, 이쪽은 실패해도
   * 던지지 않으므로 아래 조회가 먼저 끝나 예외로 빠져도 뒤에 남는 것이 없다.
   *
   * 로아가 돌려주는 정식 표기(canonicalName)를 기다리지 않고 사용자가 친 이름을
   * 그대로 쓴다. 로펙도 대소문자를 가리지 않는 것을 실측으로 확인했다.
   */
  const lopec = fetchLopec(name);

  let armory;
  try {
    armory = await fetchArmory(name);
  } catch (error) {
    if (error instanceof LostArkError && error.isNotFound) {
      throw new CharacterError(`'${name}' 캐릭터를 찾을 수 없습니다. 닉네임을 확인해 주세요`);
    }
    throw error;
  }

  const spec = toCharacterSpec(armory);
  if (!spec) {
    throw new CharacterError(`'${name}' 캐릭터를 찾을 수 없습니다. 닉네임을 확인해 주세요`);
  }

  // 로아가 돌려준 정식 표기를 쓴다. 사용자가 대소문자를 다르게 쳐도 한 행으로 모인다.
  const canonicalName = armory?.ArmoryProfile?.CharacterName ?? name;

  /*
   * 소속은 **클레임한 사람**이 먼저다.
   *
   * 칸에 이름을 치는 사람이 그 캐릭터 주인인 경우가 오히려 드물다. 공대장이 남의
   * 캐릭터를 대신 넣는 일이 흔해서, 친 사람 기준으로 묶으면 남의 부캐가 전부 공대장
   * 소속이 된다. 주인이 자기 원정대를 클레임해 두었으면 그쪽으로 붙인다(members.ts).
   */
  const memberId =
    (await findOwnerByCharacterName(instanceId, canonicalName)) ??
    (await resolveMemberId(instanceId, memberLabel));
  const role = specRole(spec);

  const spec_data = {
    className: spec.className,
    title: spec.title,
    itemLevel: spec.itemLevel,
    combatPower: spec.combatPower,
    serverName: spec.serverName,
    imageUrl: spec.imageUrl,
    classEngraving: resolveClassEngraving(spec),
    arkPassive: toJson(spec.arkPassive),
    engravings: toJson(spec.engravings),
    arkGrid: toJson(spec.arkGrid),
    ...synergyPatch(spec, role),
    ...lopecPatch(await lopec),
    syncedAt: new Date(),
    syncError: null,
  };

  // 이미 있는 캐릭터는 역할 수동 지정(roleLocked)과 기존 소속을 건드리지 않는다.
  // 소속은 이번에 값이 들어왔을 때만 덮어쓴다.
  const update: Prisma.CharacterUncheckedUpdateInput = memberId
    ? { ...spec_data, memberId }
    : spec_data;

  const create: Prisma.CharacterUncheckedCreateInput = {
    instanceId,
    name: canonicalName,
    memberId,
    role,
    ...spec_data,
  };

  const row = await prisma.character.upsert({
    where: { instanceId_name: { instanceId, name: canonicalName } },
    update,
    create,
    select: characterSelect,
  });

  // 역할을 수동으로 고정하지 않았다면 클래스 변동에 맞춰 다시 판정한다.
  if (!row.roleLocked && row.role !== role) {
    const updated = await prisma.character.update({
      where: { id: row.id },
      data: { role },
      select: characterSelect,
    });
    return toCharacterView(updated);
  }

  return toCharacterView(row);
}

/**
 * 이미 등록된 캐릭터를 다시 조회한다.
 *
 * 실패해도 **기존 스펙을 지우지 않는다.** `syncError`만 남긴다.
 * 시트의 `#REF!`처럼 값이 조용히 사라지는 상황을 만들지 않기 위해서다.
 *
 * 얼마나 묵은 것을 다시 부를지는 부르는 쪽이 정한다. 기본은 `SYNC_TTL_MS`(6시간)이고,
 * 편성 칸은 더 짧은 값을 넘긴다(`ASSIGN_SYNC_TTL_MS`). `force`는 캐시를 통째로 무시한다.
 */
export async function syncCharacter(
  instanceId: string,
  characterId: string,
  options: { force?: boolean; maxAgeMs?: number } = {},
): Promise<CharacterView> {
  return (await syncCharacterRow(instanceId, characterId, options)).character;
}

/**
 * 갱신하다가 **로아가 그런 캐릭터는 없다고 답하면 목록에서 뺀다.**
 *
 * 삭제했거나 닉네임을 바꾼 캐릭터다. 남겨 두면 갱신할 때마다 같은 실패가 쌓이고, 칸의
 * 자동완성과 숙제 화면에 이제는 없는 캐릭터가 계속 선다. 사람이 하나씩 찾아 지우던 일을
 * 대신 한다.
 *
 * **"없다"는 판정은 좁게 잡는다.** 404이거나 본문이 통째로 `null`일 때뿐이다. 응답은
 * 왔는데 프로필만 빠진 것은 부분 응답일 수 있어(ArmorySkills가 그랬다, CLAUDE.md 2-1-3)
 * 오류로만 남긴다. 지우는 것은 되돌릴 수 없고 편성 기록까지 함께 사라지므로, 일시적인
 * 누락으로 멀쩡한 캐릭터를 날리는 쪽이 남겨 두는 쪽보다 훨씬 나쁘다. 점검 중에는 503이
 * 오므로 여기에 걸리지 않는다.
 *
 * **편성 칸의 배치 경로는 이걸 쓰지 않는다**(board.ts는 `syncCharacter`). 넣는 순간
 * 지우면 배치가 통째로 실패한다. 그쪽은 지금처럼 오류만 남기고, 다음 갱신이 치운다.
 *
 * 지운 일은 이력에 `시스템`으로 남긴다. 아무도 누르지 않았는데 캐릭터가 사라졌으므로,
 * 남기지 않으면 언제 왜 빠졌는지 확인할 길이 없다(주간 초기화와 같은 이유).
 */
export type RefreshOutcome =
  | { removed: false; character: CharacterView }
  | { removed: true; name: string };

export async function refreshCharacter(
  instanceId: string,
  characterId: string,
  options: { force?: boolean; maxAgeMs?: number } = {},
): Promise<RefreshOutcome> {
  const { character, missing } = await syncCharacterRow(instanceId, characterId, options);
  if (!missing) return { removed: false, character };

  const name = await deleteCharacter(instanceId, characterId);
  if (name) {
    await logEvent({
      instanceId,
      action: "character_delete",
      actorLabel: SYSTEM_ACTOR,
      detail: { character: name, reason: "not_found" },
    });
  }
  return { removed: true, name: name ?? character.name };
}

async function syncCharacterRow(
  instanceId: string,
  characterId: string,
  options: { force?: boolean; maxAgeMs?: number },
): Promise<{ character: CharacterView; missing: boolean }> {
  const existing = await prisma.character.findFirst({
    where: { id: characterId, instanceId },
    select: characterSelect,
  });
  if (!existing) throw new CharacterError("캐릭터를 찾을 수 없습니다");

  const maxAge = options.force ? 0 : (options.maxAgeMs ?? SYNC_TTL_MS);
  const fresh = existing.syncedAt && Date.now() - existing.syncedAt.getTime() < maxAge;
  if (fresh) return { character: toCharacterView(existing), missing: false };

  // 로아와 나란히 보낸다. 로펙이 늦거나 막혀도 아래 조회는 그대로 끝난다.
  const lopec = fetchLopec(existing.name);

  // 404와 본문 null만 "없다"다. 프로필만 빠진 응답은 여기에 들지 않는다(refreshCharacter).
  let missing = false;
  try {
    const armory = await fetchArmory(existing.name).catch((error: unknown) => {
      if (error instanceof LostArkError && error.isNotFound) missing = true;
      throw error;
    });
    if (armory === null) missing = true;
    const spec = toCharacterSpec(armory);
    if (!spec) throw new LostArkError("캐릭터를 찾을 수 없습니다", 404, existing.name);

    const role = specRole(spec);
    const row = await prisma.character.update({
      where: { id: characterId },
      data: {
        className: spec.className,
        title: spec.title,
        itemLevel: spec.itemLevel,
        combatPower: spec.combatPower,
        serverName: spec.serverName,
        imageUrl: spec.imageUrl,
        classEngraving: resolveClassEngraving(spec),
        arkPassive: toJson(spec.arkPassive),
        engravings: toJson(spec.engravings),
        arkGrid: toJson(spec.arkGrid),
        ...synergyPatch(spec, role),
        ...lopecPatch(await lopec),
        syncedAt: new Date(),
        syncError: null,
        // 아크패시브로 판정하므로 동기화가 항상 최신 세팅을 따라간다.
        role,
      } satisfies Prisma.CharacterUncheckedUpdateInput,
      select: characterSelect,
    });
    return { character: toCharacterView(row), missing: false };
  } catch (error) {
    const message =
      error instanceof LostArkError
        ? error.isNotFound
          ? "조회 실패: 캐릭터를 찾을 수 없습니다 (삭제되었거나 닉네임이 바뀌었습니다)"
          : `조회 실패: ${error.message}`
        : "조회 실패: 알 수 없는 오류";

    const row = await prisma.character.update({
      where: { id: characterId },
      data: { syncError: message, syncedAt: new Date() },
      select: characterSelect,
    });
    return { character: toCharacterView(row), missing };
  }
}

/** 원정대 목록. DB를 건드리지 않고 보여주기만 한다. 요청 1회. */
export interface SiblingPreview {
  name: string;
  className: string;
  itemLevel: number | null;
  /** 이미 등록된 캐릭터인지 */
  registered: boolean;
  /**
   * 등록은 돼 있는데 **소속이 비어 있는지.**
   *
   * 편성 칸에 남이 대신 쳐 넣어 만들어진 캐릭터다(무소속으로 남긴다, board.ts).
   * 등록됐다는 이유로 불러오기에서 빼면 주인이 자기 원정대를 불러도 영영 소속이
   * 안 붙는다. 그래서 이것만 다시 고를 수 있게 열어 둔다.
   */
  unclaimed: boolean;
  /**
   * **이미 내 것으로 묶여 있는 캐릭터인지.**
   *
   * 이것도 고를 수 있어야 한다. 원정대(`Roster`)는 나중에 생긴 개념이라 그 전에 등록한
   * 캐릭터는 원정대가 비어 있고, 한 명씩 등록에서 `지정 안 함`으로 넣은 것도 마찬가지다.
   * 등록됐다는 이유로 잠그면 **내 캐릭터인데 원정대를 붙일 길이 아예 없어져** 골드
   * 지정 화면에서 영영 `원정대 미지정`으로 남는다.
   *
   * 남의 클레임을 빼앗는 것과는 다르다. 그쪽은 목록 전체를 잠그는 `owner`가 막는다.
   */
  mine: boolean;
}

/**
 * 불러오기 한 번의 결과.
 *
 * 캐릭터 목록과 **이 원정대의 주인**이 함께 온다. 주인은 캐릭터 하나하나가 아니라
 * 목록 전체에 걸리는 값이라 따로 둔다.
 */
export interface SiblingsPreview {
  siblings: SiblingPreview[];
  /**
   * 이 원정대를 이미 클레임한 **다른 사람**의 이름. 내 것이거나 임자가 없으면 null이다.
   *
   * 로아 `siblings`는 **같은 계정의 캐릭터만** 준다. 그래서 목록에 남의 소속이 하나라도
   * 있으면 아직 등록 안 된 나머지도 전부 그 사람 것이다. 캐릭터 단위로만 잠그면 그 사람이
   * 등록하지 않은 부캐를 남이 가져갈 수 있고, 그러면 실제로는 한 계정인데 원정대가 둘로
   * 갈려 골드 6명이 양쪽에서 따로 계산된다(goldEarners.ts).
   */
  owner: string | null;
  /**
   * 이 계정 캐릭터가 이미 붙어 있는 **내 원정대.** 없으면 null이다.
   *
   * 있으면 이번 불러오기가 그 원정대로 들어간다. 없을 때만 조회에 친 이름으로 새
   * 원정대를 만든다. 같은 계정을 다른 캐릭터명으로 다시 부르는 일이 흔한데, 그때마다
   * 새 원정대가 생기면 한 계정이 둘로 갈려 골드 6명이 양쪽에서 따로 계산된다.
   *
   * **이름이 아니라 행을 가리킨다.** 이름으로 찾으면 그 이름이 옛 표기일 때
   * (`kafkafelicia`) 그대로 굳어, 다시 불러도 정식 표기로 고쳐지지 않는다.
   */
  roster: { id: string; label: string } | null;
  /**
   * 조회에 쓴 캐릭터의 **로아 정식 표기.**
   *
   * 로아는 대소문자를 가리지 않고 찾아준다. 사람이 친 그대로 두면 새 원정대 이름이
   * `kafkafelicia`처럼 굳어 목록의 다른 이름들과 표기가 어긋나고, 이미 같은 원정대가
   * 있어도 라벨이 글자로는 달라 새 원정대가 하나 더 생긴다(`Roster`의 라벨 유니크는
   * 대소문자를 가린다). 캐릭터 이름을 정식 표기로 굳히는 것과 같은 이유다
   * (registerCharacter의 canonicalName).
   */
  searched: string;
}

export async function previewSiblings(
  instanceId: string,
  rawName: string,
  myMemberId: string | null,
): Promise<SiblingsPreview> {
  const name = rawName.trim();
  if (!name) throw new CharacterError("캐릭터 닉네임을 입력해 주세요");

  let siblings;
  try {
    siblings = await fetchSiblings(name);
  } catch (error) {
    if (error instanceof LostArkError && error.isNotFound) {
      throw new CharacterError(`'${name}' 캐릭터를 찾을 수 없습니다. 닉네임을 확인해 주세요`);
    }
    throw error;
  }

  if (siblings.length === 0) {
    throw new CharacterError(`'${name}'의 원정대를 불러오지 못했습니다. 닉네임을 확인해 주세요`);
  }

  const existing = await prisma.character.findMany({
    where: { instanceId, name: { in: siblings.map((s) => s.CharacterName) } },
    select: {
      name: true,
      memberId: true,
      member: { select: { label: true } },
      roster: { select: { id: true, label: true } },
    },
  });
  const registered = new Map(existing.map((c) => [c.name, c.memberId]));

  // 소속이 있는 캐릭터 하나면 충분하다. 같은 계정이라 나머지도 같은 주인이다.
  const other = existing.find((c) => c.memberId && c.memberId !== myMemberId);

  // 원정대도 하나면 충분하다. 같은 계정의 캐릭터가 둘로 갈려 있으면 앞의 것으로 모은다.
  const kept = myMemberId
    ? existing.find((c) => c.memberId === myMemberId && c.roster)?.roster
    : null;

  // 목록 안에 조회한 캐릭터가 들어 있다. 그 표기를 그대로 쓴다.
  const canonical = siblings.find(
    (s) => s.CharacterName.toLowerCase() === name.toLowerCase(),
  )?.CharacterName;

  return {
    owner: other?.member?.label ?? null,
    roster: kept ?? null,
    searched: canonical ?? name,
    siblings: siblings
      .map((s) => ({
        name: s.CharacterName,
        className: s.CharacterClassName,
        itemLevel: Number(s.ItemAvgLevel.replace(/,/g, "")) || null,
        registered: registered.has(s.CharacterName),
        unclaimed: registered.get(s.CharacterName) === null,
        mine: myMemberId !== null && registered.get(s.CharacterName) === myMemberId,
      }))
      .sort((a, b) => (b.itemLevel ?? 0) - (a.itemLevel ?? 0)),
  };
}

export interface BulkResult {
  added: string[];
  failed: { name: string; reason: string }[];
}

/**
 * 여러 캐릭터를 한 번에 등록한다. 캐릭터당 요청 1회가 나가고 큐가 직렬화한다.
 * 하나가 실패해도 나머지는 계속 진행한다.
 */
export async function registerCharacters(
  instanceId: string,
  names: string[],
  memberLabel?: string | null,
): Promise<BulkResult> {
  const result: BulkResult = { added: [], failed: [] };

  for (const name of names) {
    try {
      const character = await registerCharacter(instanceId, name, memberLabel);
      result.added.push(character.name);
    } catch (error) {
      result.failed.push({
        name,
        reason: error instanceof Error ? error.message : "알 수 없는 오류",
      });
    }
  }

  return result;
}

/**
 * 한 회차에 조회할 캐릭터 수.
 *
 * **진행률은 회차가 끝나야 움직인다.** 실행 시간만 보면 더 크게 잡아도 되지만, 크게
 * 잡으면 서른몇 개가 한 회차에 다 들어가 버튼이 `0/32`에 멎어 있다가 끝에 한 번에
 * 바뀐다. 도는 중인지 멎은 것인지 알 수 없어 다시 누르게 된다.
 *
 * 캐릭터 하나가 1초 안팎이라 5면 몇 초에 한 번씩 숫자가 오른다. 회차가 늘어난 만큼
 * 서버 왕복도 늘지만 조회에 걸리는 시간에 비하면 무시할 수 있다.
 */
const SYNC_ALL_BATCH = 5;

export interface BulkProgress extends BulkResult {
  /** 로아에서 찾을 수 없어 목록에서 뺀 캐릭터(refreshCharacter). */
  removed: string[];
  /** 이 회차까지 하고도 남은 수. 0이면 끝이다. */
  remaining: number;
}

/**
 * 갱신할 범위. 없으면 인스턴스 전체다.
 *
 * 경계가 삭제와 같다(`deleteRosterCharacters`). 화면에서 원정대 탭 하나를 잡고 도는
 * 기능이라 그 탭이 지우는 것과 같은 무리를 집어야 한다.
 */
export interface SyncScope {
  /** 사람 이름. 빈 문자열이면 소속 없는 캐릭터 묶음이다 */
  memberLabel: string;
  /** Roster.id. null이면 그 사람의 원정대 미지정 묶음이다 */
  rosterId: string | null;
}

/**
 * 범위를 캐릭터 조건으로 바꾼다.
 *
 * **화면이 보낸 id를 그대로 믿지 않는다.** 갱신은 지우는 일이 아니라 위험이 작지만,
 * 남의 원정대 id를 넣으면 그 사람 캐릭터가 대신 돌아 한도만 축낸다. 삭제와 같은
 * 방식으로 사람과 원정대가 맞물리는지 확인한다.
 */
async function resolveScope(
  instanceId: string,
  scope: SyncScope,
): Promise<{ memberId: string | null; rosterId: string | null }> {
  const label = scope.memberLabel.trim();
  // 소속 없는 묶음. 원정대가 붙을 수 없으므로 둘 다 null이다.
  if (!label) return { memberId: null, rosterId: null };

  const member = await prisma.member.findFirst({
    where: { instanceId, label },
    select: { id: true },
  });
  if (!member) throw new CharacterError("원정대를 찾을 수 없습니다");

  if (scope.rosterId) {
    const roster = await prisma.roster.findFirst({
      where: { id: scope.rosterId, instanceId, memberId: member.id },
      select: { id: true },
    });
    if (!roster) throw new CharacterError("원정대를 찾을 수 없습니다");
  }

  return { memberId: member.id, rosterId: scope.rosterId };
}

/**
 * 등록된 캐릭터를 전부 다시 조회한다. **한 회차씩 끊어서** 돈다.
 *
 * 스펙이 바뀐 것도 반영하지만, **정규화 형식이 바뀌었을 때 옛 데이터를 되살리는**
 * 용도가 더 크다. 캐릭터마다 요청 1회가 나가므로 200개면 분당 한도에 걸려 몇 분이 된다.
 * 한 번에 다 돌면 서버리스 실행 시간 제한에 잘리므로 화면이 회차를 이어 부른다.
 *
 * 어디까지 했는지는 `syncedAt`이 안다. 갱신하면 그 값이 `startedAt` 뒤로 밀리므로
 * 다음 회차는 자연히 아직 안 한 캐릭터만 집는다. 실패한 캐릭터도 `syncedAt`이 갱신되니
 * 같은 회차를 맴돌지 않는다.
 *
 * `scope`를 주면 그 원정대만 돈다. 원정대 하나는 대개 몇 개뿐이라 한두 회차에 끝나지만,
 * 회차를 나누는 구조는 그대로 쓴다 — 계정 하나에 부캐가 스물 넘게 있는 사람이 있고,
 * 나눠 도는 쪽이 실행 시간에 걸릴 걱정이 없다.
 */
export async function syncAllBatch(
  instanceId: string,
  startedAt: Date,
  scope: SyncScope | null = null,
  limit = SYNC_ALL_BATCH,
): Promise<BulkProgress> {
  const pending = {
    instanceId,
    ...(scope ? await resolveScope(instanceId, scope) : {}),
    OR: [{ syncedAt: null }, { syncedAt: { lt: startedAt } }],
  };

  const rows = await prisma.character.findMany({
    where: pending,
    select: { id: true, name: true },
    orderBy: { syncedAt: { sort: "asc", nulls: "first" } },
    take: limit,
  });

  const result: BulkResult = { added: [], failed: [] };
  const removed: string[] = [];
  for (const row of rows) {
    const outcome = await refreshCharacter(instanceId, row.id, { force: true });
    if (outcome.removed) removed.push(outcome.name);
    else if (outcome.character.syncError) {
      result.failed.push({ name: row.name, reason: outcome.character.syncError });
    } else result.added.push(outcome.character.name);
  }

  return { ...result, removed, remaining: await prisma.character.count({ where: pending }) };
}

/**
 * 같은 인스턴스에서 자동 갱신이 겹쳐 도는 것을 막는다.
 *
 * 길드원 여럿이 동시에 화면을 열면 같은 캐릭터를 두 번 조회하게 된다.
 * 프로세스 안에서만 도는 자물쇠라 완벽하지는 않지만, 흔한 겹침은 이걸로 걷힌다.
 */
const syncingInstances = new Set<string>();

/**
 * 오래된 캐릭터를 조용히 다시 조회한다. 화면이 열릴 때 자동으로 돈다.
 *
 * 사람이 `갱신`을 눌러야 최신이 되는 구조는 시트의 `#REF!`와 같은 문제를 만든다.
 * 아무도 누르지 않으면 낡은 숫자가 그대로 편성 근거가 된다.
 *
 * 한 번에 `limit`개까지만 본다. 오래 묵은 것부터 간다.
 *
 * 60인 이유는 분당 한도(95, lostark.ts)에서 손 입력과 수동 갱신 몫을 남긴 것이다.
 * 한도를 넘으면 큐가 알아서 다음 분까지 재우므로 한도 자체가 깨지지는 않지만,
 * 그러는 동안 칸에 닉네임을 친 사람이 기다리게 된다.
 *
 * 중간에 함수가 끊겨도 안전하다. 캐릭터마다 따로 저장하므로 거기까지는 남고
 * 나머지는 다음 조회에서 이어 간다.
 */
export async function syncStaleCharacters(instanceId: string, limit = 60): Promise<number> {
  if (syncingInstances.has(instanceId)) return 0;
  syncingInstances.add(instanceId);
  try {
    const cutoff = new Date(Date.now() - SYNC_TTL_MS);
    const rows = await prisma.character.findMany({
      where: { instanceId, OR: [{ syncedAt: null }, { syncedAt: { lt: cutoff } }] },
      select: { id: true },
      orderBy: { syncedAt: { sort: "asc", nulls: "first" } },
      take: limit,
    });

    let synced = 0;
    for (const row of rows) {
      // force를 주지 않는다. 그새 누가 갱신했으면 조회 없이 넘어간다.
      // 찾을 수 없는 캐릭터는 여기서 빠진다. 센 수에 넣어야 화면이 다시 그려진다.
      await refreshCharacter(instanceId, row.id);
      synced += 1;
    }
    return synced;
  } finally {
    syncingInstances.delete(instanceId);
  }
}

/** 지운 캐릭터의 이름을 돌려준다. 기록에 남기려면 지우기 전에 알아야 한다. */
export async function deleteCharacter(
  instanceId: string,
  characterId: string,
): Promise<string | null> {
  const row = await prisma.character.findFirst({
    where: { id: characterId, instanceId },
    select: { name: true },
  });
  if (!row) return null;

  await prisma.character.deleteMany({ where: { id: characterId, instanceId } });
  return row.name;
}

/**
 * 한 사람에게 묶인 캐릭터를 통째로 지운다.
 *
 * 원정대를 골라 등록하면 부캐가 한 번에 여럿 들어온다. 잘못 등록했을 때 카드를
 * 하나씩 지우게 하지 않는다.
 *
 * `label`이 비어 있으면 **아직 사람에 묶이지 않은 캐릭터**가 대상이다. 칸에 닉네임을
 * 쳐서 만들어진 캐릭터가 여기 모인다(CLAUDE.md 4장).
 *
 * 편성 기록도 함께 사라진다. 되돌릴 수 없으므로 확인은 화면에서 받는다.
 */
export async function deleteMemberCharacters(
  instanceId: string,
  label: string | null,
): Promise<string[]> {
  const name = label?.trim();

  if (!name) {
    // 이름은 지우기 전에 읽는다. 기록에 무엇이 사라졌는지 남겨야 한다.
    const rows = await prisma.character.findMany({
      where: { instanceId, memberId: null },
      select: { name: true },
      orderBy: { itemLevel: "desc" },
    });
    await prisma.character.deleteMany({ where: { instanceId, memberId: null } });
    return rows.map((r) => r.name);
  }

  const member = await prisma.member.findFirst({
    where: { instanceId, label: name },
    select: { id: true },
  });
  if (!member) throw new CharacterError("원정대를 찾을 수 없습니다");

  return prisma.$transaction(async (tx) => {
    const rows = await tx.character.findMany({
      where: { instanceId, memberId: member.id },
      select: { name: true },
      orderBy: { itemLevel: "desc" },
    });
    await tx.character.deleteMany({ where: { instanceId, memberId: member.id } });
    // 빈 사람 행은 남겨두면 화면에 나오지도 않는 찌꺼기가 된다. 그룹은 캐릭터에서 나온다.
    await tx.member.delete({ where: { id: member.id } });
    return rows.map((r) => r.name);
  });
}

/**
 * 한 사람의 캐릭터 중 **원정대 하나만** 지운다.
 *
 * 계정이 여럿인 사람은 묶음 하나에 원정대가 여럿이다. 그중 하나를 잘못 불러왔을 때
 * 통째로 지우면 멀쩡한 나머지 계정까지 날아가고, 다시 부르려면 계정마다 한 번씩
 * 반복해야 한다. 그래서 탭 단위로도 지울 수 있게 둔다.
 *
 * `rosterId`가 null이면 그 사람의 **원정대 미지정** 묶음이다. 편성 칸으로 만들어져
 * 아직 어느 계정인지 안 정해진 캐릭터들이라 화면에서도 탭 하나로 서 있다.
 *
 * **지운 이름은 클레임에서도 뺀다.** 남겨두면 그 이름이 다시 등록될 때 자동으로 같은
 * 사람에게 붙어(members.ts의 claimedNames) 잘못 클레임한 것을 지워도 풀리지 않는다.
 * 묶음 전체를 지울 때 `Member` 행까지 지우는 것과 같은 이유다.
 */
export async function deleteRosterCharacters(
  instanceId: string,
  target: { rosterId: string | null; memberLabel: string },
): Promise<string[]> {
  const label = target.memberLabel.trim();
  if (!label) throw new CharacterError("원정대를 찾을 수 없습니다");

  const member = await prisma.member.findFirst({
    where: { instanceId, label },
    select: { id: true },
  });
  if (!member) throw new CharacterError("원정대를 찾을 수 없습니다");

  // 화면이 보낸 id를 그대로 믿지 않는다. 남의 원정대를 지우는 요청일 수 있다.
  if (target.rosterId) {
    const roster = await prisma.roster.findFirst({
      where: { id: target.rosterId, instanceId, memberId: member.id },
      select: { id: true },
    });
    if (!roster) throw new CharacterError("원정대를 찾을 수 없습니다");
  }

  const where = { instanceId, memberId: member.id, rosterId: target.rosterId };

  return prisma.$transaction(async (tx) => {
    const rows = await tx.character.findMany({
      where,
      select: { name: true },
      orderBy: { itemLevel: "desc" },
    });
    await tx.character.deleteMany({ where });
    if (target.rosterId) await tx.roster.delete({ where: { id: target.rosterId } });

    const gone = new Set(rows.map((r) => r.name));
    const row = await tx.member.findUnique({
      where: { id: member.id },
      select: { claimedNames: true, _count: { select: { characters: true } } },
    });
    if (row) {
      // 캐릭터가 하나도 안 남았으면 사람 행도 지운다. 남은 원정대 행이 함께 사라진다.
      if (row._count.characters === 0) await tx.member.delete({ where: { id: member.id } });
      else {
        await tx.member.update({
          where: { id: member.id },
          data: { claimedNames: row.claimedNames.filter((name) => !gone.has(name)) },
        });
      }
    }

    return rows.map((r) => r.name);
  });
}
