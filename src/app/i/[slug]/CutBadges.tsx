import { canRunSolo, difficultyTone, isPartyRun } from "@/lib/raids";
import { formatScoreCut, isBelowEntry, scoreCutNumber } from "@/lib/scoreCut";

/**
 * 난이도 뱃지. 게임의 투력컷을 안에 함께 적는다(`마스터 ≥ 5,700`).
 *
 * 투력컷은 난이도가 정하는 값이라 한 상자에 있어야 무엇의 컷인지 묻지 않는다. 따로
 * 세우면 공대가 건 컷과 같은 종류로 읽힌다.
 *
 * **투력컷은 언제나 선다.** 게임이 막는 값이라 공대가 컷을 걸었는지와 상관없이 들어올
 * 사람이 알아야 한다. 모르는 레이드는 난이도만 적는다(raidRewards.ts).
 */
export function DifficultyBadge({
  difficulty,
  entry,
}: {
  difficulty: string | null;
  /** 게임이 정한 최소 전투력. 모르면 null */
  entry: number | null;
}) {
  if (!difficulty) return null;
  return (
    <span
      className="slot-badge shrink-0 tabular"
      data-diff={difficultyTone(difficulty)}
      title={
        entry === null
          ? undefined
          : `전투력 ${scoreCutNumber(entry)} 이상이어야 게임에서 입장할 수 있습니다`
      }
    >
      {difficulty}
      {entry !== null && ` ${formatScoreCut(entry)}`}
    </span>
  );
}

/**
 * 미정 슬롯이 동료 모드인지 파티인지.
 *
 * 같은 레이드·난이도가 두 방식으로 나란히 설 수 있어, 없으면 어느 쪽에 넣어야 하는지
 * 알 수 없다. 파티로만 가는 자리에는 달지 않는다. 고를 것이 없는 값이다.
 */
export function RunModeBadge({
  slot,
}: {
  slot: { dayOfWeek: number; difficulty: string | null; partyMode: boolean };
}) {
  if (!canRunSolo(slot.dayOfWeek, slot.difficulty)) return null;
  return <span className="slot-badge shrink-0">{isPartyRun(slot) ? "파티" : "동료"}</span>;
}

/**
 * 공대가 건 전투력 컷. **안내일 뿐이다.** 캐릭터 스펙과 견주지 않는다(CLAUDE.md 3.4-2).
 *
 * 편성표 머리글과 요일표 목록이 함께 쓴다. 저장한 값이 저기서 어떻게 서는지가 목록에서
 * 그대로 보여야 한다.
 *
 * **투력컷보다 낮은 값은 그리지 않는다.** 저장할 때 막지만 막기 전에 넣은 값과, 패치로
 * 투력컷이 오른 뒤의 옛 값이 남는다. 나란히 세우면 낮은 쪽을 보고 와도 되는 것처럼
 * 읽힌다.
 */
export function CutBadge({
  entry,
  value,
}: {
  /** 게임이 정한 최소 전투력. 모르면 null */
  entry: number | null;
  value: number | null;
}) {
  if (value === null || isBelowEntry(value, entry)) return null;
  return (
    <span
      className="slot-badge shrink-0 tabular"
      data-cut=""
      title={`전투력 컷 ${scoreCutNumber(value)} 이상 (안내입니다. 배치를 막지 않습니다)`}
    >
      전투력 {formatScoreCut(value)}
    </span>
  );
}
