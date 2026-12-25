import { difficultyTone } from "@/lib/raids";
import { formatScoreCut, isBelowEntry, scoreCutNumber } from "@/lib/scoreCut";

/**
 * 난이도 뱃지. 게임의 투력컷을 안에 함께 적는다(`마스터 ≥ 5,700`).
 *
 * 투력컷은 난이도가 정하는 값이라 한 상자에 있어야 무엇의 컷인지 묻지 않는다. 따로
 * 세우면 공대가 건 딜러컷·서폿컷과 같은 종류로 읽힌다.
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
 * 공대장이 걸어 둔 딜러컷·서폿컷.
 *
 * 편성표 머리글과 요일표 목록이 함께 쓴다. 저장한 값이 저기서 어떻게 서는지가 목록에서
 * 그대로 보여야 한다.
 *
 * **투력컷보다 낮은 값은 그리지 않는다.** 저장할 때 막지만 막기 전에 넣은 값과, 패치로
 * 투력컷이 오른 뒤의 옛 값이 남는다. 나란히 세우면 낮은 쪽을 보고 와도 되는 것처럼
 * 읽힌다.
 *
 * **한 덩어리로 묶는다.** 낱개로 두면 줄이 접힐 때 딜러만 위에 남고 서폿이 다음 줄로
 * 떨어져 같은 종류의 값으로 읽히지 않는다.
 */
export function CutBadges({
  entry,
  dps,
  sup,
}: {
  /** 게임이 정한 최소 전투력. 모르면 null */
  entry: number | null;
  dps: number | null;
  sup: number | null;
}) {
  const shownDps = isBelowEntry(dps, entry) ? null : dps;
  const shownSup = isBelowEntry(sup, entry) ? null : sup;
  if (shownDps === null && shownSup === null) return null;

  return (
    <span className="flex shrink-0 items-center gap-x-2">
      <PartyCut kind="dps" value={shownDps} />
      <PartyCut kind="sup" value={shownSup} />
    </span>
  );
}

const LABEL = { dps: "딜러", sup: "서폿" } as const;

/** 공대장이 걸어 둔 컷. **안내일 뿐이다.** 캐릭터 스펙과 견주지 않는다(CLAUDE.md 3.4-2). */
function PartyCut({ kind, value }: { kind: "dps" | "sup"; value: number | null }) {
  if (value === null) return null;
  return (
    <span
      className="slot-badge tabular"
      data-cut={kind}
      title={`${LABEL[kind]} 점수컷 ${scoreCutNumber(value)} 이상 (안내입니다. 배치를 막지 않습니다)`}
    >
      {LABEL[kind]} {formatScoreCut(value)}
    </span>
  );
}
