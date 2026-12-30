/**
 * 레이드 프리셋.
 *
 * 슬롯을 만들 때 드롭다운으로 제안하는 목록일 뿐이다. `raidName`은 자유 입력이므로
 * 신규 레이드가 나와도 앱 수정 없이 쓸 수 있다. 여기 없는 이름을 적어도 정상이다.
 *
 * 로아 OpenAPI에는 레이드 목록도 난이도도 없다(CLAUDE.md 3.3-1). 여기가 유일한 출처라
 * 패치가 나오면 손으로 채운다.
 */

import { DEFAULT_PARTY_SIZE, type PartySize } from "./positions";
import { isUndecided } from "./week";

export interface RaidPreset {
  name: string;
  /** 8인이면 4인 파티 둘, 4인이면 하나. */
  size: PartySize;
  difficulties: string[];
}

/**
 * 2부(2026-12-23)에서 골드를 주는 레이드 셋과, **파티로 갈 수 있는** 난이도.
 *
 * 노말은 동료 모드(혼자)에만 남아 권하지 않는다. 미정 칸에 혼자 도는 노말을 적고
 * 싶으면 직접 치면 되고, 골드와 컷은 표(raidRewards.ts)에 있다.
 */
export const RAID_PRESETS: RaidPreset[] = [
  { name: "벨가르딘", size: 8, difficulties: ["하드", "마스터", "나이트메어"] },
  { name: "세르카", size: 4, difficulties: ["하드", "마스터", "나이트메어"] },
  { name: "지평의 성당", size: 4, difficulties: ["하드", "마스터"] },
];

function presetFor(raidName: string): RaidPreset | undefined {
  return RAID_PRESETS.find((r) => r.name === raidName.trim());
}

/** 프리셋에 있는 이름이면 난이도 후보를 준다. 없으면 기본 후보. */
export function difficultiesFor(raidName: string): string[] {
  return presetFor(raidName)?.difficulties ?? ["노말", "하드"];
}

/**
 * 프리셋에 있는 이름이면 인원을 준다. 없으면 8인.
 *
 * 자유 입력이라 모르는 이름이 얼마든지 들어온다. 8인이 훨씬 흔하므로 그쪽으로 둔다.
 */
export function sizeFor(raidName: string): PartySize {
  return presetFor(raidName)?.size ?? DEFAULT_PARTY_SIZE;
}

/** "벨가르딘 하드"처럼 화면에 한 줄로 표시한다. */
export function raidLabel(raidName: string, difficulty: string | null | undefined): string {
  return difficulty ? `${raidName} ${difficulty}` : raidName;
}

/**
 * 파티로 가는 자리인가. 아니면 동료 모드(혼자)이고 골드가 전부 귀속이다(raidRewards.ts).
 *
 * 요일이 있으면 사람을 모은 것이고, 나이트메어는 동료 모드에 없다. 그래서 고를 수
 * 있는 것은 미정의 나머지 난이도뿐이고 그때만 `partyMode`를 본다.
 */
export function isPartyRun(slot: {
  dayOfWeek: number;
  difficulty: string | null | undefined;
  partyMode: boolean;
}): boolean {
  return canRunSolo(slot.dayOfWeek, slot.difficulty) ? slot.partyMode : true;
}

/** 동료 모드로도 갈 수 있는 자리인가. 요일표 폼이 고르는 칸을 열지 정한다. */
export function canRunSolo(dayOfWeek: number, difficulty: string | null | undefined): boolean {
  return isUndecided(dayOfWeek) && difficulty?.trim() !== "나이트메어";
}

/**
 * 난이도 → 뱃지 색 이름.
 *
 * 노말 파랑, 하드 주황, 나이트메어 보라. 게임 밖에서 이미 굳은 관행이라 앱이 새로
 * 정하지 않고 그대로 따른다. 2부에 생긴 마스터는 굳은 색이 없어 셋과 갈리는 분홍을 준다. 요일 하나에 슬롯이 여럿 늘어서는 화면이라 글자를 읽기
 * 전에 색으로 먼저 갈리는 편이 훑기 좋다.
 *
 * `1·2·3단계`는 지평의 성당이 2부 전까지 쓰던 이름이다. 지난 주차 편성에 남아 있어
 * 색을 지우지 않는다.
 *
 * 옛 슬롯이나 자유 입력으로 들어온 모르는 값은 색 없이 회색 뱃지로 둔다. 아무 색이나
 * 붙이면 같은 파랑이 두 가지 뜻을 갖는다.
 */
const DIFFICULTY_TONES: Record<string, string> = {
  노말: "normal",
  하드: "hard",
  마스터: "master",
  나이트메어: "nightmare",
  "1단계": "normal",
  "2단계": "hard",
  "3단계": "nightmare",
};

export function difficultyTone(difficulty: string | null | undefined): string | undefined {
  return DIFFICULTY_TONES[difficulty?.trim() ?? ""];
}
