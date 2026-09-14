"use client";

import { useActionState } from "react";

import type { RosterLaneView } from "@/lib/board";

import { type CellState, lanePinAction } from "./actions";
import { PinIcon } from "./icons";

const IDLE: CellState = { status: "idle", message: "" };

/**
 * 원정대 줄의 전원 고정.
 *
 * **미정 슬롯에서 레이드 단위 전원 고정을 대신한다.** 한 슬롯에 여러 원정대가 각자
 * 도는 레이드라 레이드로 켜면 남의 원정대까지 함께 꽂힌다(SlotHeader).
 *
 * 카드 보기와 간략 보기가 같은 것을 쓴다. 줄 머리글은 두 보기가 다르게 그리지만
 * 이 버튼은 같은 자리, 같은 모양이라야 보기를 오갈 때 찾는 곳이 바뀌지 않는다.
 *
 * **빈 줄에는 세우지 않는다.** 꽂을 자리가 없어 눌러도 아무 일이 없고, 맨 아래
 * `다른 원정대` 줄이 그렇다.
 */
export function LanePin({
  slug,
  slotId,
  week,
  lane,
}: {
  slug: string;
  slotId: string;
  /** 고정은 그 주차의 자리 핀을 움직인다. 화면이 보고 있는 주차를 그대로 보낸다. */
  week: string;
  lane: RosterLaneView;
}) {
  const [state, toggle, pending] = useActionState(lanePinAction, IDLE);

  if (lane.cells.length === 0) return null;

  return (
    <form action={toggle} className="contents">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="slotId" value={slotId} />
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="rosterId" value={lane.rosterId ?? ""} />
      <input type="hidden" name="memberId" value={lane.memberId ?? ""} />
      <input type="hidden" name="pinned" value={lane.pinned ? "false" : "true"} />
      <button
        type="submit"
        disabled={pending}
        title={
          lane.pinned
            ? "다음 주에 이 원정대가 비워집니다"
            : "이 원정대를 매주 그대로 유지합니다"
        }
        /*
         * 줄 머리글의 오른쪽 끝이다. 레이드 머리글의 전원 고정과 같은 자리라야
         * 미정과 다른 요일을 오갈 때 찾는 곳이 바뀌지 않는다(SlotHeader).
         *
         * `leading-none`이 있어야 글자가 가운데에 선다. 기본 줄 높이는 글자보다
         * 한참 커서 그 여백이 글자 아래에 쌓이고, flex가 가운데로 맞추는 것은
         * 글자가 아니라 그 줄 상자라 글자만 위로 붙어 보인다.
         */
        className={`ml-auto flex items-center gap-1 rounded border px-1.5 py-1 text-[11px] leading-none transition-colors ${
          lane.pinned
            ? "border-accent/50 bg-accent/15 text-accent"
            : "border-border text-text-faint hover:text-text"
        }`}
      >
        {/* 자리 고정·레이드 고정과 같은 그림이다. 단위만 다르다. */}
        <PinIcon pinned={lane.pinned} />
        {lane.pinned ? "전원 고정 켜짐" : "전원 고정"}
      </button>
      {state.status === "error" && <span className="text-danger">{state.message}</span>}
    </form>
  );
}
