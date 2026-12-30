"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { type EntryCut, canEnter } from "@/lib/entryCut";

/**
 * 이미 등록된 캐릭터.
 *
 * 칸마다 배열을 내려보내면 같은 목록이 칸 수만큼 직렬화된다. 한 번만 실어 보내고
 * 컨텍스트로 꺼내 쓴다. **전투력 내림차순으로 들어온다.**
 */
export interface KnownCharacter {
  name: string;
  /** 보고 있는 사람의 캐릭터인가. 내 것만 아무것도 안 쳤을 때 먼저 보여준다 */
  mine: boolean;
  /** 원정대. 미정 슬롯의 원정대 줄이 그 원정대 캐릭터를 먼저 권하는 데 쓴다 */
  rosterId: string | null;
  /** 후보 줄에 이름과 함께 적는다. 동명이 아니어도 누구인지 알아보는 데 쓴다 */
  className: string | null;
  itemLevel: number | null;
  /** 후보 줄에 적고, 최소 전투력에 못 미치는 캐릭터를 후보에서 빼는 데 쓴다 */
  combatPower: number | null;
}

/** 후보 목록이 화면 가장자리에 남겨야 할 여백. */
const MARGIN = 8;

/** 입력창과 후보 목록 사이. */
const GAP = 4;

const KnownNamesContext = createContext<readonly KnownCharacter[]>([]);

export function KnownNamesProvider({
  characters,
  children,
}: {
  characters: readonly KnownCharacter[];
  children: ReactNode;
}) {
  return <KnownNamesContext value={characters}>{children}</KnownNamesContext>;
}

/**
 * 후보를 고른다. 목록은 이미 전투력 내림차순이라 순서를 그대로 물려받는다.
 *
 * **아무것도 안 쳤을 때는 내 캐릭터만 보여준다.** 편성표에서 칸을 누르는 사람은 대개
 * 자기 캐릭터를 넣으려는 것이고, 길드 전체 목록을 먼저 들이밀면 그 중에서 자기 것을
 * 찾아야 한다. 남의 캐릭터를 대신 넣을 때는 이름을 알고 있으므로 한 글자만 치면 된다.
 *
 * `taken`은 이미 같은 레이드에 들어가 있는 캐릭터다. 한 캐릭터는 같은 레이드를 한 주에
 * 한 번만 가므로(3.4-1) 애초에 후보로 두지 않는다.
 *
 * `entryCut`은 게임이 정한 입장 템레벨과 최소 전투력이다(raidRewards.ts). 미달 캐릭터도 같은 이유로
 * 후보에서 뺀다 — 권해봐야 넣는 순간 경고가 붙을 이름이다.
 *
 * **거르는 것은 후보뿐이고 입력을 막지는 않는다**(CLAUDE.md 3.4). 이름을 직접 치면
 * 그대로 들어가고 칸에 경고가 선다. 그날까지 올려 오기로 하고 미리 자리를 잡아 두는
 * 일이 흔하다.
 *
 * 스펙을 모르는 캐릭터와 컷을 모르는 레이드(둘 다 `null`)는 그냥(entryCut.ts)
 * 지나간다. 모르는 값으로 후보를 지우면 멀쩡한 이름이 목록에서 사라져, 등록되지 않은
 * 이름을 친 것과 화면이 똑같아진다.
 *
 * `rosterId`가 오면 아무것도 안 쳤을 때 **내 것이 아니라 그 원정대 것**을 권한다. 미정
 * 슬롯의 원정대 줄 끝 칸이다 — 그 줄에 서 있는 것이 곧 채우려는 원정대다. 남의 줄이라도
 * 대신 넣는 일이 흔해 내 것으로 좁히지 않는다. 한 글자라도 치면 평소대로 전체다.
 */
function suggest(
  characters: readonly KnownCharacter[],
  query: string,
  taken: ReadonlySet<string>,
  entryCut: EntryCut | undefined,
  rosterId: string | null,
): KnownCharacter[] {
  const q = query.trim().toLowerCase();
  const pool = characters.filter(
    (c) =>
      !taken.has(c.name) &&
      (!entryCut || canEnter(entryCut, c)),
  );

  if (!q) {
    return pool.filter((c) => (rosterId ? c.rosterId === rosterId : c.mine)).slice(0, 8);
  }

  /*
   * 딱 맞는 이름을 맨 앞에 둔다.
   *
   * 예전에는 "이미 다 친 이름을 다시 권할 것 없다"며 걸러냈는데, 그러면 이름을 끝까지
   * 친 순간 후보가 하나도 안 남아 목록이 닫힌다. **다 쳤을 때가 목록이 가장 필요한
   * 때다.** 등록된 이름이 맞는지, 오타는 아닌지를 그 줄로 확인한다. 목록이 사라지면
   * 등록 안 된 이름을 친 것과 화면이 똑같아진다.
   *
   * 다른 이름이 이 이름을 품고 있으면(캔캠 / 캔캠브레이커) 그때만 목록이 남아 있었으니
   * 동작도 들쭉날쭉했다.
   *
   * 앞자리 후보에도 딸려 들어가지만 목록 순서가 전투력순이라 그냥 두면 뒤로 밀린다.
   * 따로 담아 앞에 붙인다.
   *
   * 여덟 개를 채우면 멈추던 것도 뺐다. 앞자리 후보가 먼저 여덟이면 정작 딱 맞는 이름을
   * 못 보고 끝난다. 목록은 길드 인원만큼이고 memo 안에서 도는 계산이라 다 훑어도 싸다.
   */
  const exact: KnownCharacter[] = [];
  const starts: KnownCharacter[] = [];
  const contains: KnownCharacter[] = [];
  for (const character of pool) {
    const lower = character.name.toLowerCase();
    if (lower === q) exact.push(character);
    else if (lower.startsWith(q)) starts.push(character);
    else if (lower.includes(q)) contains.push(character);
  }
  return [...exact, ...starts, ...contains].slice(0, 8);
}

/**
 * 닉네임 입력.
 *
 * `<datalist>`를 쓰면 브라우저가 오른쪽에 펼침 화살표를 그려 콤보박스처럼 보인다.
 * 이 칸은 목록에서 고르는 자리가 아니라 이름을 치는 자리이고, 등록되지 않은 캐릭터도
 * 그대로 받아야 한다. 그래서 친 글자에 맞는 후보만 아래에 띄운다.
 */
export function NameInput({
  name,
  pending,
  resetOn,
  error,
  taken,
  entryCut,
  rosterId,
  placeholder,
  className,
  autoFocus,
  onCancel,
}: {
  name: string;
  /** 조회 중. 칸 자체가 상태를 말하므로 아래에 줄을 더하지 않는다. */
  pending?: boolean;
  /** 이 값이 바뀌면 입력을 비운다. 배치가 끝났다는 신호로 쓴다. */
  resetOn?: unknown;
  /** 실패 사유. 칸 위에 말풍선으로 띄운다. */
  error?: string | null;
  /** 이미 같은 레이드에 들어간 캐릭터. 후보에서 뺀다 */
  taken?: readonly string[];
  /** 이 레이드의 입장 조건. 미달 캐릭터를 후보에서 뺀다. 직접 입력은 막지 않는다 */
  entryCut?: EntryCut;
  /** 아무것도 안 쳤을 때 이 원정대 캐릭터를 권한다. 없으면 내 캐릭터다 */
  rosterId?: string | null;
  placeholder?: string;
  /** 표에서는 테두리 없는 칸으로 쓴다. 기본은 카드 안의 입력창이다. */
  className?: string;
  /** 차 있는 칸을 눌러 연 입력은 열자마자 손이 가 있어야 한다. */
  autoFocus?: boolean;
  /**
   * 넣지 않고 그만두었다. **Esc와 칸 밖 클릭 두 가지뿐이다.**
   *
   * 차 있는 칸을 눌러 여는 입력(간략 보기)이 쓴다. 아무것도 하지 않고 물러난 것이므로
   * 부르는 쪽이 원래 이름을 되돌린다. 빈 칸은 되돌릴 것이 없어 넘기지 않는다.
   */
  onCancel?: () => void;
}) {
  const characters = useContext(KnownNamesContext);
  const [value, setValue] = useState("");
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  /**
   * 넣고 나서 목록을 다시 열 것인가. 후보를 골라 넣었고 손이 아직 칸에 있을 때만 참이다.
   *
   * ref가 아니라 state다. 읽는 곳이 렌더 중(아래 `resetOn`)이라 ref로 두면 그 값이
   * 화면에 반영되지 않을 수 있다.
   */
  const [reopen, setReopen] = useState(false);
  const listId = useId();
  /** 후보 목록의 화면 좌표. 아직 재기 전이면 null이다 */
  const [box, setBox] = useState<{ left: number; top: number } | null>(null);

  /*
   * 배치가 끝나면 친 이름을 지운다.
   *
   * 보통은 칸이 캐릭터 카드로 바뀌면서 이 입력창이 사라지지만, 딜 칸에 폿을 치면
   * 폿 자리로 옮겨 앉아 이 칸은 빈 채로 남는다. 그때 방금 친 이름이 그대로 있으면
   * 넣긴 넣었는데 실패한 것처럼 보인다.
   *
   * effect가 아니라 렌더 중에 맞춘다. React가 권하는 "prop이 바뀌면 state를 맞추는"
   * 방식이고, effect로 하면 화면을 한 번 그린 뒤 또 그리게 된다.
   */
  const [lastReset, setLastReset] = useState(resetOn);
  if (resetOn !== lastReset) {
    setLastReset(resetOn);
    if (resetOn) {
      if (value !== "") setValue("");
      /*
       * 후보를 골라 넣었으면 목록을 다시 연다.
       *
       * 미정 원정대 줄은 넣고 나도 같은 칸이 그대로 남아(추가 열이 한 칸 옆으로
       * 옮겨 앉을 뿐) 손이 계속 거기 있다. 그런데 `choose`가 목록을 닫아둔 채라
       * 커서만 깜빡이고 아무것도 안 뜬다 — 한 원정대에 여러 캐릭터를 잇달아 넣는
       * 자리인데 매번 칸을 다시 눌러야 했다.
       *
       * 이름을 끝까지 치고 엔터를 친 경우는 목록이 닫힌 적이 없어 그냥 다시 뜬다.
       * 여기서 맞추는 것은 **골라서 넣은 쪽만 다르게 굴던 것**이다.
       */
      if (reopen) {
        setReopen(false);
        setOpen(true);
      }
    }
  }

  /*
   * 말풍선은 **글자를 고치는 순간 사라진다.**
   *
   * 실패 사유는 액션 상태에 남아 있어 그냥 두면 계속 떠 있다. 이름을 고쳐 쓰는 동안
   * 옛 오류가 칸 위를 덮고 있으면 방금 친 것이 잘못된 줄 알게 된다.
   *
   * 같은 오류가 다시 날 수도 있어(같은 이름을 또 보냄) 다시 보낼 때마다 되살린다.
   */
  const [dismissed, setDismissed] = useState(false);
  const [lastError, setLastError] = useState(error);
  const [lastPending, setLastPending] = useState(pending);
  if (error !== lastError || pending !== lastPending) {
    setLastError(error);
    setLastPending(pending);
    if (dismissed) setDismissed(false);
  }

  const takenSet = useMemo(() => new Set(taken ?? []), [taken]);
  const items = useMemo(
    () => suggest(characters, value, takenSet, entryCut, rosterId ?? null),
    [characters, value, takenSet, entryCut, rosterId],
  );
  const showing = open && !pending && items.length > 0;

  /*
   * 후보 목록은 **화면 기준으로 띄운다.**
   *
   * 간략 보기의 표는 가로로 밀리는 상자 안에 있다(globals.css의 .board-party). 칸에
   * 붙여 그리면 목록이 그 상자에 갇혀 아래가 잘리고, 없던 세로 스크롤까지 생긴다.
   * 미정 원정대 줄의 추가 칸에서 실제로 그랬다. 경고 말풍선이 같은 이유로 이미
   * fixed다(Reveal.tsx).
   *
   * 자리는 입력창에서 재어 인라인으로 싣는다. min-width도 마찬가지다 — fixed의 기준이
   * 화면이라 100%로 두면 목록이 화면 폭만큼 벌어진다. 재기 전에 먼저 박는 이유는 그
   * 값이 곧 목록의 폭을 바꾸기 때문이다. 나중에 박으면 방금 잰 폭이 틀린 값이 된다.
   */
  const place = useCallback(() => {
    const input = inputRef.current;
    const list = listRef.current;
    if (!input || !list) return;

    const anchor = input.getBoundingClientRect();
    list.style.minWidth = anchor.width + "px";
    const { offsetWidth: width, offsetHeight: height } = list;

    /*
     * 아래가 모자라면 위로 뒤집는다.
     *
     * absolute였을 때는 화면 밖으로 나가도 굴려서 끌어올 수 있었지만, fixed는 화면을
     * 굴려도 목록이 입력창을 따라다녀 영영 안 보인다. 위도 모자라면 그냥 아래다 —
     * 어느 쪽도 안 되는 높이에서 뒤집어봐야 가리는 곳만 바뀐다.
     */
    const below = anchor.bottom + GAP;
    const above = anchor.top - GAP - height;
    const top = below + height > window.innerHeight - MARGIN && above > MARGIN ? above : below;

    const right = Math.max(window.innerWidth - MARGIN - width, MARGIN);
    const left = Math.min(Math.max(anchor.left, MARGIN), right);

    // 안 움직였으면 그대로 둔다. 렌더마다 재는 훅이라(아래) 값을 매번 새로 담으면
    // 그 자체가 다음 렌더를 부른다.
    setBox((prev) => (prev && prev.left === left && prev.top === top ? prev : { left, top }));
  }, []);

  /*
   * 그리기 전에, 그리고 **렌더마다** 자리를 잡는다.
   *
   * 페인트 뒤에 옮기면 목록이 왼쪽 위에서 미끄러져 온다. 의존 목록을 두지 않는 이유는
   * 칸이 움직이는 이유가 이 컴포넌트 바깥에 있기 때문이다 — 미정 원정대 줄에 한 명을
   * 넣으면 그 캐릭터의 원정대 줄이 위에 새로 서면서 아래의 `다른 원정대` 칸이 통째로
   * 밀린다. 목록은 화면 기준(fixed)이라 따라가지 않고 엉뚱한 자리에 떠 있었다.
   *
   * 판이 다시 그려지면 이 컴포넌트도 함께 그려지므로 그때마다 다시 재면 된다. 자리가
   * 그대로면 state를 건드리지 않아(place) 렌더가 늘지 않는다.
   *
   * 스크롤을 캡처로 듣는 이유는 본문이 화면이 아니라 상자 안에서 굴러(MainScroll)
   * 이벤트가 위로 올라오지 않기 때문이다. 이쪽은 열려 있는 동안만 걸어 둔다.
   *
   * **닫을 때 좌표를 지우지 않는다.** 지워봐야 다음에 열 때 페인트 전에 다시 재므로
   * 옛 값이 화면에 나오는 일이 없고, 닫는 길마다 렌더가 한 번씩 더 돈다.
   */
  useLayoutEffect(() => {
    if (showing) place();
  });

  useEffect(() => {
    if (!showing) return;

    window.addEventListener("scroll", place, { passive: true, capture: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [showing, place]);

  /** 후보를 고르면 그대로 넣고 폼을 보낸다. 한 번 더 엔터를 치게 하지 않는다. */
  function choose(picked: string) {
    inputRef.current?.setCustomValidity("");
    setValue(picked);
    setOpen(false);
    setActive(-1);
    // 넣고 나서 이 칸이 그대로 남으면 목록을 다시 연다(위의 resetOn).
    setReopen(true);
    // 값이 state로 반영된 뒤 제출되도록 다음 프레임으로 미룬다.
    requestAnimationFrame(() => inputRef.current?.form?.requestSubmit());
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    // 조회 중에는 아무것도 받지 않는다. 엔터를 또 치면 "조회 중…"이 그대로 넘어간다.
    if (pending) {
      e.preventDefault();
      return;
    }
    if (e.key === "Escape") {
      if (showing) {
        // 목록부터 닫는다. 목록을 닫자고 누른 Esc가 칸까지 되돌리면 치던 이름이 함께 날아간다.
        e.preventDefault();
        setOpen(false);
        setActive(-1);
      } else {
        setValue("");
        onCancel?.();
      }
      return;
    }
    if (!showing) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? items.length - 1 : i - 1));
    } else if (e.key === "Enter" && active >= 0) {
      // 후보를 짚어둔 상태의 엔터는 그 후보를 고르는 것이다.
      e.preventDefault();
      choose(items[active]!.name);
    }
  }

  return (
    <div className="combo">
      <input
        ref={inputRef}
        name={name}
        // 사람이 칸을 눌러 연 입력이다. 열어 놓고 다시 누르게 하지 않는다.
        autoFocus={autoFocus}
        // 조회하는 동안 칸이 곧 상태 표시다. 값을 잠깐 바꿔 끼우고 손대지 못하게 둔다.
        value={pending ? "조회 중…" : value}
        readOnly={pending}
        required
        /*
         * 빈 채로 보내면 브라우저가 "Please fill out this field."를 띄운다. 그 문구는
         * 브라우저 UI 언어를 따라가서 이 화면과 따로 논다. 우리 문구로 갈아 끼운다.
         * 값이 바뀔 때 지우지 않으면 고쳐 넣어도 계속 막힌다(onChange, choose).
         */
        onInvalid={(e) => e.currentTarget.setCustomValidity("캐릭터 닉네임을 입력해 주세요")}
        autoComplete="off"
        placeholder={placeholder ?? "캐릭터 입력"}
        role="combobox"
        aria-expanded={showing}
        aria-controls={listId}
        aria-autocomplete="list"
        onChange={(e) => {
          if (pending) return;
          e.target.setCustomValidity("");
          setDismissed(true);
          setValue(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={onKeyDown}
        /*
         * 후보를 클릭하는 중에도 blur가 먼저 나므로 닫는 것을 조금 미룬다.
         *
         * 그만두는 것도 여기서 알린다. 후보 줄은 mousedown을 막아 focus를 뺏지 않으니
         * 여기까지 온 blur는 정말로 칸 밖으로 나간 것이다.
         */
        onBlur={() =>
          setTimeout(() => {
            setOpen(false);
            // 칸을 떠났으면 넣기가 끝나도 목록을 되살리지 않는다. 손이 없는 칸에
            // 목록만 떠 있으면 아래를 가릴 뿐이다.
            setReopen(false);
            onCancel?.();
          }, 120)
        }
        onFocus={() => setOpen(!pending)}
        className={className ?? "char-input"}
      />

      {/*
        실패 사유는 칸 위에 띄운다. 아래에 줄로 붙이면 칸이 그만큼 자라 입력창이
        위로 밀리고, 방금 친 자리에서 손이 한 번 헛돈다.
      */}
      {error && !dismissed && !showing && (
        <p role="alert" className="combo-error">
          {error}
        </p>
      )}

      {showing && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          className="combo-list combo-list--float"
          // 재기 전 한 프레임은 감춘다. 0,0에 한 번 그려 놓고 옮기면 목록이 튄다.
          style={box ? { left: box.left, top: box.top } : { visibility: "hidden" }}
        >
          {items.map((item, i) => (
            <li key={item.name}>
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(item.name)}
                className={`combo-item ${i === active ? "is-active" : ""}`}
              >
                <span className="truncate">{item.name}</span>
                {/* 직업과 전투력은 누구인지 가려내는 단서일 뿐이라 이름보다 흐리게 둔다. */}
                {item.className && <span className="combo-meta">{item.className}</span>}
                {item.combatPower !== null && (
                  <span className="combo-meta tabular">{item.combatPower.toFixed(2)}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
