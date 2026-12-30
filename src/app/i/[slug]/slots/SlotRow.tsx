"use client";

import { type HTMLAttributes, type KeyboardEvent, useActionState, useState } from "react";

import { raidEntryCut } from "@/lib/raidRewards";
import { raidLabel } from "@/lib/raids";
import type { SlotView } from "@/lib/slots";
import { dayName, isUndecided } from "@/lib/week";

import { type SlotState, archiveSlotAction } from "./actions";
import { ConfirmButton } from "../ConfirmButton";
import { CutBadge, DifficultyBadge, RunModeBadge } from "../CutBadges";
import { GripIcon } from "../icons";
import { SlotForm } from "./SlotForm";

const IDLE: SlotState = { status: "idle", message: "" };

/** 정해진 것이 없는 칸. 폼의 잠긴 시간 칸과 같은 표시다. */
const NO_VALUE = "-";

/** 끌기에 필요한 것. 순서는 목록이 들고 있다(SlotList). */
export interface SlotDrag {
  active: boolean;
  row: Pick<
    HTMLAttributes<HTMLElement>,
    "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel"
  >;
  onKeyDown: (e: KeyboardEvent) => void;
}

export function SlotRow({
  slug,
  slot,
  drag,
}: {
  slug: string;
  slot: SlotView;
  /** 옮길 곳이 없으면(한 줄뿐이면) null */
  drag: SlotDrag | null;
}) {
  const [editing, setEditing] = useState(false);
  const [archiveState, archive, archiving] = useActionState(archiveSlotAction, IDLE);

  const entry = raidEntryCut(slot.raidName, slot.difficulty).minCombatPower;

  if (editing) {
    return (
      <li className="rounded border border-accent/40 bg-surface p-3">
        <SlotForm slug={slug} slot={slot} onDone={() => setEditing(false)} />
      </li>
    );
  }

  return (
    <li
      {...drag?.row}
      className={`group flex flex-wrap items-center gap-x-3 gap-y-1 rounded border px-3 py-2 ${
        drag?.active ? "border-accent/40 bg-accent/10" : "border-border bg-surface"
      } ${drag ? "cursor-grab select-none active:cursor-grabbing" : ""}`}
    >
      {/* touch-none이 있어야 손가락으로 끌 때 화면이 따라 내려가지 않는다. */}
      {drag && (
        <button
          type="button"
          data-grip
          onKeyDown={drag.onKeyDown}
          title="끌어서 순서를 바꿉니다"
          aria-label={`${raidLabel(slot.raidName, slot.difficulty)} 순서 바꾸기. 위아래 화살표로 옮깁니다`}
          className="-my-1 -mr-1.5 -ml-1.5 flex shrink-0 cursor-grab touch-none py-1 text-text-faint transition-colors group-hover:text-text-dim active:cursor-grabbing"
        >
          <GripIcon />
        </button>
      )}
      {/*
        미정 줄은 두 칸 모두 "-"다. 요일도 시각도 정해진 것이 없고, 어느 무리인지는
        바로 위의 "미정" 제목이 이미 말한다. 칸을 없애지는 않는다. 없애면 그 줄만
        레이드 이름이 왼쪽으로 밀려 목록이 어긋나 보인다.
      */}
      <span className="w-8 shrink-0 text-sm text-text-dim">
        {isUndecided(slot.dayOfWeek) ? NO_VALUE : dayName(slot.dayOfWeek)}
      </span>
      <span className="w-14 shrink-0 text-sm tabular">
        {isUndecided(slot.dayOfWeek) ? NO_VALUE : slot.startTime}
      </span>
      {/*
        편성표 머리글과 같은 뱃지다. 저장한 값이 저기서 어떻게 서는지 여기서 그대로 보인다.
        이름과 한 덩어리로 묶는 이유는 아래 컷 뱃지와 같다 — 줄이 접힐 때 난이도만
        다음 줄로 떨어지면 어느 레이드의 난이도인지 알 수 없다.
      */}
      <span className="flex items-center gap-x-2">
        <span className="font-medium">{slot.raidName}</span>
        <DifficultyBadge difficulty={slot.difficulty} entry={entry} />
      </span>
      <RunModeBadge slot={slot} />
      {slot.partySize === 4 && (
        <span className="rounded bg-surface-2 px-1.5 py-0.5 text-xs text-text-dim">4인</span>
      )}
      {slot.keepRoster && (
        <span className="rounded bg-accent/15 px-1.5 py-0.5 text-xs text-accent">
          전원 고정
        </span>
      )}
      {/* 편성표에 걸리는 뱃지와 같다. 저장한 값을 확인하러 편성표로 가지 않는다. */}
      <CutBadge entry={entry} value={slot.powerCut} />

      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rounded border border-border px-2 py-1 text-xs text-text-dim hover:text-text"
        >
          수정
        </button>
        <form action={archive}>
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="slotId" value={slot.id} />
          <ConfirmButton
            message={`${raidLabel(slot.raidName, slot.difficulty)}을(를) 요일표에서 내리시겠습니까?
과거 편성 기록은 남습니다.`}
            confirmLabel="내리기"
            disabled={archiving}
            className="rounded border border-transparent px-2 py-1 text-xs text-text-faint hover:border-danger/40 hover:text-danger disabled:opacity-50"
          >
            내리기
          </ConfirmButton>
        </form>
      </div>

      {archiveState.status === "error" && (
        <p className="w-full text-xs text-danger">{archiveState.message}</p>
      )}
    </li>
  );
}
