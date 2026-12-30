"use client";

import { startTransition, useActionState, useState } from "react";

import { classEmblem } from "@/lib/classEmblems";
import { GOLD_LIMIT, goldEarnerIds, isManual } from "@/lib/goldEarners";

import { type GoldState, setGoldEarnersAction } from "./actions";

const IDLE: GoldState = { status: "idle", message: "" };

export interface GoldCharacter {
  id: string;
  name: string;
  className: string | null;
  /** 자동 여섯을 고르는 기준(goldEarners.ts). 줄에는 전투력을 적는다 */
  itemLevel: number | null;
  combatPower: number | null;
  goldEarner: boolean | null;
}

export interface GoldRoster {
  /** Roster.id. 아직 원정대가 안 붙은 묶음은 빈 문자열이다 */
  id: string;
  label: string;
  characters: GoldCharacter[];
}

/**
 * 원정대별 골드 획득 캐릭터 지정.
 *
 * 로아는 **원정대 하나에서 여섯 캐릭터만** 주간 레이드 골드를 받는다. 나머지는
 * 여섯이 다 찼을 때 전부 귀속으로 받는다. 숙제 화면의 골드 합계가 이 여섯에서 나온다.
 *
 * 기본은 템레벨 상위 여섯 자동이다(goldEarners.ts). 여기는 그 자동이 실제와 다를 때만
 * 들어오는 자리다. 대부분의 사람은 한 번도 열어보지 않아도 맞는 값을 본다.
 *
 * **탭이 원정대다.** 계정이 여럿인 사람은 원정대마다 따로 여섯을 받으므로 한 목록에
 * 늘어놓으면 어느 여섯인지 셀 수 없다.
 */
export function GoldPanel({ slug, rosters }: { slug: string; rosters: GoldRoster[] }) {
  const [active, setActive] = useState(0);
  const [state, submit, saving] = useActionState(setGoldEarnersAction, IDLE);

  const roster = rosters[active] ?? rosters[0];
  if (!roster) return null;

  return (
    <section className="space-y-2 rounded border border-border bg-surface p-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="text-sm font-semibold">골드 획득 캐릭터</h2>
        <span className="text-xs text-text-faint">
          원정대마다 {GOLD_LIMIT}명까지 주간 레이드 골드를 받습니다
        </span>
      </div>

      {/* 원정대가 하나뿐이면 탭이 무엇을 고르는 것인지 알 수 없어 숨긴다. */}
      {rosters.length > 1 && (
        <div className="flex flex-wrap gap-1 border-b border-border">
          {rosters.map((item, index) => (
            <button
              key={item.id || "__none__"}
              type="button"
              onClick={() => setActive(index)}
              data-active={index === active}
              className="day-tab"
            >
              {item.label}
              <span className="day-badge">{item.characters.length}</span>
            </button>
          ))}
        </div>
      )}

      <GoldForm
        key={roster.id}
        slug={slug}
        roster={roster}
        submit={submit}
        saving={saving}
        state={state}
      />
    </section>
  );
}

function GoldForm({
  slug,
  roster,
  submit,
  saving,
  state,
}: {
  slug: string;
  roster: GoldRoster;
  submit: (formData: FormData) => void;
  saving: boolean;
  state: GoldState;
}) {
  /*
   * 지금 골드를 받는 캐릭터로 켜 둔다.
   *
   * 자동이면 자동이 고른 여섯이 켜져 있다. 화면을 열자마자 "지금 누가 받는지"가 보여야
   * 하고, 고치려는 사람은 거기서 한둘만 바꾸면 된다. 빈 채로 두면 여섯을 처음부터
   * 다시 골라야 한다.
   */
  const initial = goldEarnerIds(roster.characters);
  const [picked, setPicked] = useState<Set<string>>(initial);
  const manual = isManual(roster.characters);

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const over = picked.size > GOLD_LIMIT;

  /**
   * 보낼 값은 DOM이 아니라 상태에서 모은다(SlotForm과 같은 이유).
   *
   * `<form action={...}>`이면 액션이 끝난 뒤 React가 폼을 초기화한다. 체크박스가 제어
   * 컴포넌트라 `picked`는 그대로인데 DOM만 처음 그린 값으로 돌아간다. 저장하자마자
   * 체크가 옛 지정으로 되돌아가 보이고, 그 상태로 한 번 더 저장하면 **DOM에 남은 옛
   * 값이 실려 가서 정말로 되돌아간다.** onSubmit으로 직접 보내면 초기화가 일어나지 않는다.
   *
   * 디스패치는 트랜지션 안에서 부른다. 그래야 `saving`이 켜진다.
   */
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const data = new FormData();
    data.set("slug", slug);
    data.set("roster", roster.id);
    // 화면 순서대로 싣는다. Set 순서는 토글한 순서라 뜻이 없다.
    for (const character of roster.characters) {
      if (picked.has(character.id)) data.append("earner", character.id);
    }
    startTransition(() => submit(data));
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2">

      <ul className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
        {roster.characters.map((character) => {
          const on = picked.has(character.id);
          return (
            <li key={character.id}>
              <label
                className={`flex cursor-pointer items-center gap-2 rounded border px-2 py-1.5 text-sm transition-colors ${
                  on
                    ? "border-accent/50 bg-accent/10"
                    : "border-border text-text-dim hover:border-border-strong"
                }`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggle(character.id)}
                  className="accent-[var(--accent)]"
                />
                <span className="min-w-0 flex-1 truncate">{character.name}</span>
                {/*
                  직업 문장. 여섯 줄이 이름만으로 늘어서 있으면 어느 줄이 무엇인지
                  글자를 읽어야 한다. 편성표 간략 보기와 같은 그림·같은 자리다.
                */}
                <span className="flex shrink-0 items-center gap-1 text-xs text-text-faint">
                  {classEmblem(character.className) && (
                    // 게임 자산 SVG라 next/image를 거치지 않는다(숙제 화면과 같은 이유).
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={classEmblem(character.className)!}
                      alt=""
                      width={16}
                      height={16}
                      loading="lazy"
                      className="board-emblem board-emblem--faint"
                    />
                  )}
                  {character.className ?? "?"}
                </span>
                <span className="shrink-0 text-xs tabular text-text-faint">
                  {character.combatPower?.toFixed(2) ?? "-"}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className={over ? "text-danger" : "text-text-faint"}>
          {picked.size} / {GOLD_LIMIT}
        </span>
        <span className="text-text-faint">
          {manual ? "직접 지정한 상태입니다" : "지금은 템레벨 상위 6명 자동입니다"}
        </span>

        {/*
          전부 해제하면 자동으로 돌아간다. 되돌리기 버튼을 따로 두지 않는 이유는,
          "아무도 골드를 안 받는다"는 상태가 게임에 없어서 그 뜻으로 읽힐 일이 없기
          때문이다. 버튼을 하나 덜 두는 편이 낫다.
        */}
        {picked.size > 0 && (
          <button
            type="button"
            onClick={() => setPicked(new Set())}
            className="text-text-faint underline hover:text-text"
          >
            자동으로 되돌리기
          </button>
        )}

        <button
          type="submit"
          disabled={saving || over}
          className="btn-inline ml-auto rounded bg-accent px-3 py-1 font-medium text-accent-contrast transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {saving ? "저장 중…" : "저장"}
        </button>

        {state.status !== "idle" && (
          <span className={state.status === "error" ? "text-danger" : "text-ok"}>
            {state.message}
          </span>
        )}
      </div>
    </form>
  );
}
