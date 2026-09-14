"use client";

import { useActionState } from "react";

import type { BoardSlotView } from "@/lib/board";
import { difficultyTone } from "@/lib/raids";
import { formatScoreCut, scoreCutNumber } from "@/lib/scoreCut";
import { isUndecided } from "@/lib/week";

import { type CellState, keepRosterAction } from "./actions";
import { PinIcon } from "./icons";

const IDLE: CellState = { status: "idle", message: "" };

/**
 * 슬롯 머리글. 카드 보기와 간략 보기가 함께 쓴다.
 *
 * 난이도·시간·인원 수는 뱃지로 둘러 레이드 이름과 갈라 놓는다. 글자만 나란히 두면
 * "벨가르딘 나이트메어 20:00 1/8"이 한 덩어리로 읽혀 어디까지가 이름인지 흐려진다.
 */
export function SlotHeader({
  slug,
  week,
  slot,
  editable,
}: {
  slug: string;
  /** 전원 고정이 그 주차의 자리 핀까지 움직이므로 함께 보낸다. */
  week: string;
  slot: BoardSlotView;
  editable: boolean;
}) {
  const [state, toggleKeep, toggling] = useActionState(keepRosterAction, IDLE);

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border px-3 py-2">
        {/*
          난이도는 이름에서 떼어 뱃지로 세운다.

          "벨가르딘 하드"처럼 붙여 두면 이름의 일부로 읽혀, 같은 레이드가 난이도만
          다르게 두 줄 서 있을 때 뒷글자를 읽어야 갈린다. 색을 입히면 훑는 것만으로
          걸린다. 모르는 난이도는 색 없이 회색으로 선다(raids.ts).

          이름과 한 덩어리로 묶는다. 아래 점수컷과 같은 이유로, 줄이 접힐 때 난이도만
          떨어져 나가면 어느 레이드의 난이도인지 알 수 없다.
        */}
        <span className="flex items-center gap-x-2">
          <h3 className="font-semibold">{slot.raidName}</h3>
          {slot.difficulty && (
            <span className="slot-badge" data-diff={difficultyTone(slot.difficulty)}>
              {slot.difficulty}
            </span>
          )}
        </span>

        {/* 미정 칸에는 시각이 없다. 채워 넣은 값을 보여주면 약속처럼 읽힌다. */}
        {!isUndecided(slot.dayOfWeek) && (
          <span className="slot-badge tabular">{slot.startTime}</span>
        )}
        {/*
          자리가 다 차면 색이 바뀐다. 더 넣을 곳이 없다는 뜻이라 훑을 때 걸려야 한다.

          미정은 원정대마다 따로 도는 자리라 한도가 없다(positions.ts). `3/8`로 적으면
          없는 상한이 생기고, 여덟을 넘는 순간 `11/8`이 된다. 인원만 적는다.
        */}
        {isUndecided(slot.dayOfWeek) ? (
          <span className="slot-badge tabular" title={`${slot.filled}명`}>
            {slot.filled}명
          </span>
        ) : (
          <span
            className="slot-badge tabular"
            data-full={slot.filled >= slot.partySize ? "" : undefined}
            title={
              slot.filled >= slot.partySize
                ? "자리가 모두 찼습니다"
                : `${slot.partySize}자리 중 ${slot.filled}명`
            }
          >
            {slot.filled}/{slot.partySize}
          </span>
        )}

        {/*
          점수컷 — 걸어 둔 공대만 내건다.
          자리 수 바로 뒤에 서는 이유는 "몇 자리 남았나" 다음에 "내가 들어갈 수 있나"가
          오기 때문이다. 이름·시각과 섞이지 않게 색으로 갈라 둔다.

          **둘을 한 덩어리로 묶는다.** 낱개로 두면 줄이 접힐 때 딜러만 위에 남고 서폿이
          다음 줄로 떨어진다. 하나는 이름 옆, 하나는 저 아래에 서니 같은 종류의 값으로
          읽히지 않고 서폿 컷만 빠뜨리고 지나가게 된다. 둘을 합쳐야 200px 남짓이라
          어느 폭에서든 함께 접힌다.
        */}
        {(slot.dpsScoreCut !== null || slot.supScoreCut !== null) && (
          <span className="flex shrink-0 items-center gap-x-2">
            <ScoreCut kind="dps" value={slot.dpsScoreCut} />
            <ScoreCut kind="sup" value={slot.supScoreCut} />
          </span>
        )}

        {/*
          미정에는 레이드 단위 전원 고정을 내걸지 않는다.

          이 슬롯 하나에 **여러 원정대가 각자 도는 레이드**가 담긴다(CLAUDE.md 2-1).
          레이드로 켜면 남의 원정대까지 함께 꽂히고, 정작 내 원정대만 매주 들고 가려는
          사람은 그럴 방법이 없다. 대신 원정대 줄마다 토글이 선다(SlotCard·CompactSlot).
        */}
        {editable && !isUndecided(slot.dayOfWeek) && (
          <form action={toggleKeep} className="ml-auto">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="slotId" value={slot.id} />
            <input type="hidden" name="week" value={week} />
            <input type="hidden" name="keepRoster" value={slot.keepRoster ? "false" : "true"} />
            <button
              type="submit"
              disabled={toggling}
              title={
                slot.keepRoster
                  ? "다음 주에 인원이 비워집니다"
                  : "이 공대 전원을 매주 그대로 유지합니다"
              }
              // leading-none이 있어야 글자가 가운데에 선다(LanePin의 같은 자리).
              className={`flex items-center gap-1 rounded border px-2 py-1 text-xs leading-none transition-colors ${
                slot.keepRoster
                  ? "border-accent/50 bg-accent/15 text-accent"
                  : "border-border text-text-faint hover:text-text"
              }`}
            >
              {/* 자리 고정과 같은 그림이다. 하나는 자리, 하나는 공대 전체라는 차이뿐이다. */}
              <PinIcon pinned={slot.keepRoster} />
              {slot.keepRoster ? "전원 고정 켜짐" : "전원 고정"}
            </button>
          </form>
        )}
      </header>

      {state.status === "error" && (
        <p className="px-3 pt-2 text-xs text-danger">{state.message}</p>
      )}
    </>
  );
}

const CUT_LABEL = { dps: "딜러", sup: "서폿" } as const;

/**
 * 점수컷 뱃지.
 *
 * **안내일 뿐이다.** 캐릭터 스펙과 견주지 않으므로 미달인 사람이 들어와도 이 뱃지는
 * 그대로다. 막지 않는다는 규칙(CLAUDE.md 3.4)에 맞고, 애초에 이 숫자가 전투력인지
 * 템레벨인지도 앱은 모른다(scoreCut.ts).
 */
function ScoreCut({ kind, value }: { kind: "dps" | "sup"; value: number | null }) {
  if (value === null) return null;

  const label = CUT_LABEL[kind];
  return (
    <span
      className="slot-badge tabular"
      data-cut={kind}
      title={`${label} 점수컷 ${scoreCutNumber(value)} 이상 (안내입니다. 배치를 막지 않습니다)`}
    >
      {label} {formatScoreCut(value)}
    </span>
  );
}
