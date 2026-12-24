"use client";

import type { EntryCut } from "@/lib/entryCut";
import type { BoardSlotView, CellView, PartyView, RosterLaneView } from "@/lib/board";
import { NEW_SEAT } from "@/lib/positions";
import { synergyLabel, type SynergyKind } from "@/lib/synergy";

import { Cell } from "./Cell";
import { LanePin } from "./LanePin";
import { SlotHeader } from "./SlotHeader";

/**
 * 시너지 종류별 색.
 *
 * 파티마다 붙는 칩이 전부 같은 회색이면 무엇이 들어왔는지 세어봐야 안다. 색을 나눠
 * 두면 편성표를 훑는 것만으로 빠진 시너지가 눈에 걸린다. 색값은 globals.css에 있다.
 *
 * 모든 종류를 요구하는 Record라 시너지가 새로 생기면 여기서 컴파일이 막힌다.
 */
const SYNERGY_CLASS: Record<SynergyKind, string> = {
  공증: "syn-atk",
  받피증: "syn-taken",
  방깍: "syn-def",
  치적: "syn-crit",
  치피증: "syn-critdmg",
  백헤드: "syn-back",
  마나: "syn-mana",
  공이속: "syn-speed",
  서폿: "syn-sup",
};

export function SlotCard({
  slug,
  week,
  slot,
  editable,
}: {
  slug: string;
  week: string;
  slot: BoardSlotView;
  editable: boolean;
}) {
  return (
    <section className="rounded border border-border bg-surface">
      <SlotHeader slug={slug} week={week} slot={slot} editable={editable} />

      <div className="space-y-3 p-3">
        {slot.rosters && (
          <RosterLanes slug={slug} week={week} slot={slot} lanes={slot.rosters} editable={editable} />
        )}

        {slot.parties.map((party) => (
          <Party
            key={party.index}
            slug={slug}
            slotId={slot.id}
            week={week}
            party={party}
            taken={slot.takenNames}
            entryCut={slot.entryCut}
            // 파티가 하나뿐인 4인 레이드에 "1파티"는 알려주는 것이 없다.
            showLabel={slot.parties.length > 1}
            editable={editable}
          />
        ))}

      </div>
    </section>
  );
}

/** 미정 슬롯의 줄 끝 칸. 번호는 서버가 고른다(positions.ts의 NEW_SEAT). */
const ADD_CELL: CellView = {
  position: NEW_SEAT,
  assignmentId: null,
  pinned: false,
  character: null,
  createdByLabel: null,
  mine: false,
  warnings: [],
};

/**
 * 미정 슬롯 — 원정대마다 한 줄.
 *
 * 미정은 사람을 모으지 않고 원정대마다 따로 도는 레이드라 파티로 가를 것이 없다. 파티
 * 격자에 담으면 여러 원정대가 섞여 누가 무엇을 도는지 읽히지 않고, 파티 시너지 요약은
 * 아무 뜻 없는 칩이 된다.
 *
 * **칸은 파티와 같은 4열이다.** 넘치면 다음 줄로 접는다. 넓은 화면에서 열을 늘리면 카드가
 * 좁아져 다른 요일 탭과 모양이 달라지고, 가로로 밀게 두면 원정대 하나를 보려고 밀어야 해
 * 묶은 이유가 사라진다. 폰에서도 같은 4열이라 카드가 알아서 접힌다(Cell.tsx).
 *
 * 줄마다 끝에 빈 칸이 하나 붙는다. 그 원정대에 한 명 더 넣는 자리라 아무것도 안 쳤을 때
 * 그 원정대 캐릭터를 권한다. 맨 아래 `다른 원정대` 줄은 이 공대에 아직 없는 원정대를
 * 넣는 자리다 — 넣고 나면 제 원정대 줄로 올라간다.
 */
function RosterLanes({
  slug,
  week,
  slot,
  lanes,
  editable,
}: {
  slug: string;
  week: string;
  slot: BoardSlotView;
  lanes: RosterLaneView[];
  editable: boolean;
}) {
  const common = {
    slug,
    slotId: slot.id,
    week,
    taken: slot.takenNames,
    entryCut: slot.entryCut,
    editable,
  };

  if (lanes.length === 0 && !editable) {
    return <p className="text-xs text-text-faint">비어 있습니다.</p>;
  }

  return (
    <>
      {lanes.map((lane) => (
        <div key={lane.key}>
          {/* 파티 줄의 시너지 칩과 같은 높이라야 보기를 오갈 때 줄 간격이 그대로다. */}
          <div className="mb-1 flex min-h-[1.35rem] flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="font-medium text-text">{lane.label}</span>
            {lane.owner && <span className="text-text-faint">{lane.owner}</span>}
            <span className="text-text-faint tabular">{lane.cells.length}명</span>
            {/* 미정의 전원 고정은 원정대 줄에 붙는다(LanePin). */}
            {editable && <LanePin slug={slug} slotId={slot.id} week={week} lane={lane} />}
          </div>

          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            {lane.cells.map((cell) => (
              <Cell key={cell.position} {...common} cell={cell} />
            ))}
            {editable && (
              <Cell
                {...common}
                cell={ADD_CELL}
                rosterId={lane.rosterId}
                presenceKey={`${NEW_SEAT}:${lane.key}`}
                emptyLabel="추가"
              />
            )}
          </div>
        </div>
      ))}

      {editable && (
        <div>
          {lanes.length > 0 && (
            <div className="mb-1 flex min-h-[1.35rem] items-baseline text-xs">
              <span className="font-medium text-text-dim">다른 원정대</span>
            </div>
          )}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            <Cell
              {...common}
              cell={ADD_CELL}
              presenceKey={`${NEW_SEAT}:other`}
              emptyLabel="추가"
            />
          </div>
        </div>
      )}
    </>
  );
}

/**
 * 4인 파티 한 줄. 딜 3 + 폿 1이 한 파티다.
 * 시너지가 파티 단위로 적용되므로 요약도 파티마다 붙인다.
 */
function Party({
  slug,
  slotId,
  week,
  party,
  taken,
  entryCut,
  showLabel,
  editable,
}: {
  slug: string;
  slotId: string;
  week: string;
  party: PartyView;
  taken: string[];
  entryCut: EntryCut;
  showLabel: boolean;
  editable: boolean;
}) {
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        {showLabel && (
          <span className="text-xs font-medium text-text-dim">{party.index + 1}파티</span>
        )}
        {party.synergies.length === 0 ? (
          // 칩과 같은 모양이라야 첫 사람이 들어올 때 줄 높이가 그대로다.
          <span className="syn syn-none">시너지 없음</span>
        ) : (
          party.synergies.map((synergy) => (
            <span
              key={synergy.kind}
              className={`syn ${SYNERGY_CLASS[synergy.kind]}`}
              title={`${synergy.label} — ${synergy.sources.join(", ")}`}
            >
              <span>
                {synergyLabel(synergy.kind)}
                {/* 수치는 종류마다 고정이라 함께 보여준다. 서폿은 딜러마다 달라 비어 있다. */}
                {synergy.value && ` ${synergy.value}`}
              </span>
              {/* 어느 직업이 주는지. 자리를 옮길 때 무엇이 따라 빠지는지 알아야 한다. */}
              <span className="syn-from">{synergy.sources.join("·")}</span>
              {synergy.count > 1 && <span className="syn-count">×{synergy.count}</span>}
            </span>
          ))
        )}
      </div>

{/*
        4인 파티가 늘 한 줄에 보여야 한다. 두 줄로 갈리면 어느 넷이 한 파티인지
        눈으로 다시 묶어야 하고, 시너지가 4인 단위라 그게 곧 오독으로 이어진다.
        좁아지면 카드가 함께 좁아진다(Cell.tsx의 세로 배치).
      */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
        {party.cells.map((cell) => (
          <Cell
            key={cell.position}
            slug={slug}
            slotId={slotId}
            week={week}
            cell={cell}
            taken={taken}
            entryCut={entryCut}
            editable={editable}
          />
        ))}
      </div>
    </div>
  );
}
