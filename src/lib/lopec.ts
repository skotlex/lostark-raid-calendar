import "server-only";

/**
 * 로펙(lopec.kr) 점수.
 *
 * **공식 API가 아니다.** 로펙에는 공개 API가 없고(`/api/...` 경로 자체가 없다), 우리가
 * 읽는 것은 Next.js 페이지가 서버에서 그려 내려보내는 RSC 페이로드다. 점수가 거기에
 * JSON으로 박혀 온다.
 *
 *     "specPoint":8235.293298315568
 *
 * **그래서 언제든 깨질 수 있다.** 로펙이 배포 한 번 하면 키 이름이나 페이로드 모양이
 * 바뀔 수 있고, 봇 가드(응답이 굽는 `__Host-lopec_guard` 쿠키)를 조이면 통째로 막힐
 * 수도 있다. 특히 **Vercel 데이터센터 IP는 먼저 막히는 쪽**이다.
 *
 * 막히는 날 편성표가 이상해지면 안 되므로 이 파일은 **아무것도 던지지 않는다.**
 * 실패는 전부 null이고, 부르는 쪽은 그때 점수 칸을 건드리지 않아 옛 값이 그대로 선다
 * (`characters.ts`의 `lopecPatch`). 조회 실패가 기존 스펙을 지우지 않는 것과 같은
 * 태도다(CLAUDE.md 3.2).
 *
 * 값이 묵은 캐시가 아닌 것은 실측으로 확인했다. 로펙이 돌려준 템레벨·전투력이 로아
 * 공식 API 응답과 소수점까지 같았다. 로펙도 페이지를 그릴 때 armory를 받아 계산한다.
 */

const BASE_URL = "https://lopec.kr";

/**
 * 로펙이 늦어도 우리 동기화까지 같이 붙잡히지 않게 한다.
 *
 * 로아 조회는 이미 끝나 있고 여기서 못 받아봐야 점수 한 칸이 비는 것뿐이라,
 * 오래 기다릴 이유가 없다.
 */
const TIMEOUT_MS = 8_000;

/**
 * 점수로 볼 수 있는 범위.
 *
 * 엉뚱한 자리를 긁어 0이나 말도 안 되는 값을 저장하면 화면이 조용히 거짓말을 한다.
 * 빈칸이 낫다(CLAUDE.md 2-3의 골드 표와 같은 태도).
 */
const MAX_SCORE = 10_000_000;

/** 역슬래시. 소스에 직접 쓰면 읽는 사람이 몇 겹인지 세어야 한다. */
const BACKSLASH = String.fromCharCode(92);

/**
 * 점수를 담고 있는 자리. **앞에서부터 먼저 잡히는 것을 쓴다.**
 *
 * `specPoint`는 클라이언트 컴포넌트로 넘어가는 prop이고, `dbScore`는 같은 값이 담긴
 * 다른 자리다. 한쪽 이름이 바뀌어도 다른 쪽으로 버틴다.
 */
const SCORE_KEYS = ["specPoint", "dbScore"];

/**
 * 페이로드에서 숫자 하나를 꺼낸다.
 *
 * `"key":null`처럼 값이 빠져 있으면 잡히지 않는다. 숫자만 무는 것이 그 구실도 한다.
 */
function readNumber(flat: string, key: string): number | null {
  const match = flat.match(new RegExp('"' + key + '":[ ]*(-?[0-9]+(?:[.][0-9]+)?)'));
  if (!match) return null;

  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 && value < MAX_SCORE ? value : null;
}

export interface LopecSnapshot {
  score: number;
  /**
   * **로펙이 점수를 잴 때 본 전투력.**
   *
   * 로펙은 캐릭터마다 armory 응답을 캐시해 두고(태그 `lostark:{닉네임}`) 사람이 페이지의
   * `갱신`을 눌러야 버린다. 그래서 장비를 바꾼 뒤 아무도 로펙에 들르지 않으면 점수가
   * 옛 스펙으로 계산된 채 남는다.
   *
   * 이 값이 그걸 알려준다. 우리가 같은 순간에 받은 전투력과 다르면 **점수가 지금 스펙을
   * 반영하지 않은 것**이다. 로펙에 아무것도 시키지 않고, 요청을 하나도 늘리지 않고 안다.
   *
   * 못 읽으면 null이다. 그때는 시각으로 떨어진다(`isScoreBehind`).
   */
  combatPower: number | null;
}

/**
 * 페이로드를 읽는다.
 *
 * **같은 값이 두 가지 모양으로 온다.** `RSC: 1`로 받으면 플라이트 텍스트라 따옴표가
 * 날것이지만, 페이지 HTML로 받으면 `self.__next_f.push()`의 문자열 안이라 따옴표마다
 * 역슬래시가 붙는다. 그래서 **찾기 전에 역슬래시를 걷어낸다.** 두 모양을 각각 물고 있는
 * 정규식보다 이쪽이 읽기 쉽고, 로펙이 이스케이프를 한 겹 더 씌워도 그대로 돈다.
 *
 * CSS 클래스(`CharacterProfileCard_score__z_bcp`)로 긁지 않는다. 그 해시는 빌드마다
 * 바뀌는 값이라 로펙이 배포할 때마다 끊긴다.
 *
 * **`itemLevel`은 쓰지 않는다.** 페이로드에 여러 번 나오는데 앞자리는 캐릭터 값이 아니라
 * 레이드 입장 기준선(1800·1795·1790)이라, 집으면 멀쩡한 캐릭터가 어긋난 것으로 읽힌다.
 * 전투력은 한 번만 나와 헷갈릴 자리가 없다.
 */
export function parseLopec(payload: string): LopecSnapshot | null {
  const flat = payload.split(BACKSLASH).join("");

  for (const key of SCORE_KEYS) {
    const score = readNumber(flat, key);
    if (score !== null) return { score, combatPower: readNumber(flat, "combatPower") };
  }
  return null;
}

/**
 * 저장해 둔 로펙 점수가 지금 스펙과 다른 순간의 값인가. **두 신호를 순서대로 본다.**
 *
 * **1순위 — 로펙이 본 전투력** (정확하다)
 *
 * 로펙은 armory 응답을 캐시하고 사람이 `갱신`을 눌러야 버린다. 그래서 장비를 바꾼 뒤
 * 아무도 로펙에 안 들르면 점수가 옛 스펙으로 남는다. 우리가 같은 순간에 받은 전투력과
 * 견주면 바로 걸린다. **고치는 사람은 로펙에서 갱신을 누르면 된다.**
 *
 * **2순위 — 두 시각의 차** (전투력을 모를 때)
 *
 * 점수와 스펙은 같은 순간에 함께 저장되므로(`characters.ts`의 `lopecPatch`) 평소에는
 * 시각이 같다. 벌어지는 것은 우리 쪽 조회가 실패했을 때뿐이다. 이 칸이 생기기 전에
 * 저장된 행이나 페이로드에서 전투력을 못 읽은 경우가 여기로 온다.
 *
 * 1순위를 앞에 두는 이유는 **2순위가 혼자서는 헛돌기 때문**이다. 로펙이 며칠 막혀 있어도
 * 그동안 장비를 안 바꿨으면 저장된 점수는 여전히 맞는 값이라 알릴 것이 없다.
 *
 * **모르면 지나간다.** 점수가 없으면 뒤처질 것도 없다(CLAUDE.md 3.4).
 *
 * 얼마나 벌어져야 뒤처진 것으로 볼지는 **부르는 쪽이 정한다.** 기준이 되는 값(스펙을
 * 다시 받는 주기)을 `characters.ts`가 갖고 있고, 그 파일은 prisma를 물고 있어 여기서
 * 가져오면 이 파일이 DB 없이는 못 도는 파일이 된다.
 */
export type ScoreLag =
  /** 로펙이 옛 스펙으로 잰 점수다. 로펙에서 갱신을 누르면 풀린다 */
  | "behind"
  /** 우리가 점수를 다시 받아오지 못했다 */
  | "missed";

export function scoreLag(
  score: number | null,
  ourPower: number | null,
  lopecPower: number | null,
  syncedAt: Date | null,
  lopecSyncedAt: Date | null,
  maxGapMs: number,
): ScoreLag | null {
  if (score === null) return null;

  if (ourPower !== null && lopecPower !== null) {
    return ourPower === lopecPower ? null : "behind";
  }

  if (!syncedAt || !lopecSyncedAt) return null;
  return syncedAt.getTime() - lopecSyncedAt.getTime() > maxGapMs ? "missed" : null;
}

/**
 * 로펙 점수를 받아온다. **실패하면 null이고 던지지 않는다.**
 *
 * `RSC: 1`을 붙이면 페이지 HTML(162KB) 대신 플라이트 페이로드(66KB)만 온다. 우리가
 * 읽을 값은 그 안에 다 있어서 나머지를 받을 이유가 없다.
 *
 * 브라우저인 척하지 않는다. 우리가 무엇인지 밝히고, 로펙이 막기로 하면 막히는 것이 맞다.
 */
export async function fetchLopec(name: string): Promise<LopecSnapshot | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;

  try {
    const res = await fetch(`${BASE_URL}/character/specPoint/${encodeURIComponent(trimmed)}`, {
      headers: {
        // 이 헤더 하나가 응답을 3분의 1로 줄인다.
        RSC: "1",
        // 헤더 값은 latin-1만 담는다. 한글을 넣으면 fetch가 보내기도 전에 던진다.
        "User-Agent": "LostArkRaidCalendar/1.0 (guild raid planner; score lookup)",
      },
      // 로펙도 사람이 볼 때마다 새로 계산한다. 우리 쪽 캐시는 Character 행이 진다.
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    // 없는 캐릭터는 400이다. 막힌 것(403·429)과 굳이 갈라 다루지 않는다 —
    // 어느 쪽이든 이번에는 점수를 모르고, 모를 때 하는 일이 같다.
    if (!res.ok) return null;

    return parseLopec(await res.text());
  } catch {
    // 타임아웃·네트워크 오류. 로펙이 죽어도 로아 동기화는 그대로 끝나야 한다.
    return null;
  }
}
