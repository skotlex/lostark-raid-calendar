"use client";

import { startTransition, useRef, useState, useTransition } from "react";

import type { SlotView } from "@/lib/slots";

import { SlotRow } from "./SlotRow";
import { reorderSlotsAction } from "./actions";

/** 목록에서 한 줄을 다른 자리로 옮긴다. */
function move(list: readonly string[], from: number, to: number): string[] {
  const next = [...list];
  const [picked] = next.splice(from, 1);
  next.splice(to, 0, picked);
  return next;
}

/**
 * 한 요일의 줄들. 끌어서 순서를 바꾼다.
 *
 * **요일을 넘겨 끌 수는 없다.** 요일이 바뀌면 그 공대의 약속이 통째로 옮겨지고 미정은
 * 자리 이름까지 달라진다. 손이 미끄러져 일어날 일이 아니라 `수정`에서 고르게 둔다.
 *
 * 마우스는 줄 어디를 잡아도 되고, 손가락은 손잡이만 잡힌다. 줄 전체를 내주면 목록을
 * 훑어 내릴 때마다 순서가 흐트러진다.
 */
export function SlotList({ slug, slots }: { slug: string; slots: readonly SlotView[] }) {
  const serverOrder = slots.map((s) => s.id).join(",");
  const [order, setOrder] = useState<string[]>(() => slots.map((s) => s.id));
  const [seed, setSeed] = useState(serverOrder);
  // 줄이 늘거나 남이 옮겼으면 서버를 따른다. effect로 하면 옛 순서가 한 번 그려진다.
  if (seed !== serverOrder) {
    setSeed(serverOrder);
    setOrder(slots.map((s) => s.id));
  }

  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();
  const listRef = useRef<HTMLUListElement>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const byId = new Map(slots.map((s) => [s.id, s]));
  const rows = order.map((id) => byId.get(id)).filter((s) => s !== undefined);
  const movable = rows.length > 1;

  function commit(next: readonly string[]) {
    if (next.join(",") === serverOrder) return;
    setError("");
    startSaving(async () => {
      const result = await reorderSlotsAction(slug, slots[0].dayOfWeek, [...next]);
      if (result.status !== "error") return;
      // 저장되지 않은 순서를 그대로 두면 바뀐 줄 알고 화면을 떠난다.
      startTransition(() => {
        setError(result.message);
        setOrder(slots.map((s) => s.id));
      });
    });
  }

  function onPointerDown(index: number, e: React.PointerEvent<HTMLElement>) {
    if (!movable || saving || e.button !== 0) return;
    const target = e.target as HTMLElement;
    const grip = target.closest("[data-grip]");
    // 버튼과 확인 창은 제 할 일이 있다. 손잡이만 예외다.
    if (!grip && (e.pointerType !== "mouse" || target.closest("button, dialog"))) return;
    // 줄에 묶어 두지 않으면 빠르게 끌 때 줄 밖으로 새어 멈춘다.
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragIndex(index);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (dragIndex === null) return;
    const kids = [...(listRef.current?.children ?? [])];
    const over = kids.findIndex((kid) => e.clientY < kid.getBoundingClientRect().bottom);
    const to = over < 0 ? kids.length - 1 : over;
    if (to === dragIndex) return;
    // 지나가는 자리마다 바로 바꾼다. 놓을 곳을 따로 그리지 않아도 결과가 보인다.
    setOrder(move(rows.map((s) => s.id), dragIndex, to));
    setDragIndex(to);
  }

  function onPointerUp() {
    if (dragIndex === null) return;
    setDragIndex(null);
    commit(order);
  }

  /** 끌기가 끊겼으면(전화·창 전환) 놓은 것이 아니다. 되돌린다. */
  function onPointerCancel() {
    if (dragIndex === null) return;
    setDragIndex(null);
    setOrder(slots.map((s) => s.id));
  }

  /** 끌기는 마우스나 손가락이 있어야 한다. 손잡이에 초점을 두고 화살표로도 옮긴다. */
  function onKeyDown(index: number, e: React.KeyboardEvent) {
    const to = e.key === "ArrowUp" ? index - 1 : e.key === "ArrowDown" ? index + 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (saving || to < 0 || to >= rows.length) return;
    const next = move(rows.map((s) => s.id), index, to);
    setOrder(next);
    commit(next);
  }

  return (
    <>
      <ul ref={listRef} className="space-y-1.5">
        {rows.map((slot, index) => (
          <SlotRow
            key={slot.id}
            slug={slug}
            slot={slot}
            drag={
              movable
                ? {
                    active: index === dragIndex,
                    row: {
                      onPointerDown: (e) => onPointerDown(index, e),
                      onPointerMove,
                      onPointerUp,
                      onPointerCancel,
                    },
                    onKeyDown: (e) => onKeyDown(index, e),
                  }
                : null
            }
          />
        ))}
      </ul>
      {error && <p className="text-xs text-danger">{error}</p>}
      {saving && <p className="sr-only">순서를 저장하는 중입니다</p>}
    </>
  );
}
