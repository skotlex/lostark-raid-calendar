"use client";

import { createContext, useContext } from "react";

import type { SpecView } from "./specView";

/**
 * 칸에 세울 점수를 화면 전체가 함께 읽는다.
 *
 * 값을 아는 곳은 레이아웃(쿠키 한 줄)인데 쓰는 곳은 편성 칸·간략 표·캐릭터 카드로
 * 여러 겹 아래다. prop으로 내리면 `SlotCard`·`CharacterGroup`처럼 이 값을 쓰지도
 * 않는 중간 컴포넌트가 전부 칸을 하나씩 늘려 받아 넘겨야 한다. 접속자 표식이 같은
 * 이유로 context를 쓴다(Presence.tsx).
 *
 * **레이아웃에 두는 것이 중요하다.** 편성표뿐 아니라 캐릭터 관리·숙제까지 같은 값을
 * 보여주므로 페이지마다 따로 심으면 한 곳을 빠뜨렸을 때 화면마다 다른 숫자가 선다.
 *
 * 기본값이 전투력인 것은 `toSpecView`와 같은 이유다 — 로아가 직접 주는 값이라 누구에게나
 * 차 있고, 로펙은 동기화가 한 번 돌아야 채워진다.
 */
const SpecViewContext = createContext<SpecView>("combat");

export function SpecViewProvider({
  value,
  children,
}: {
  value: SpecView;
  children: React.ReactNode;
}) {
  return <SpecViewContext value={value}>{children}</SpecViewContext>;
}

export function useSpecView(): SpecView {
  return useContext(SpecViewContext);
}
