import { NextResponse, type NextRequest } from "next/server";

import { syncAllBatch } from "@/lib/characters";
import { prisma } from "@/lib/prisma";

// 요청을 받아야 판단이 서므로 프리렌더 대상이 아니다.
export const dynamic = "force-dynamic";

/*
 * 캐릭터마다 요청 1회라 전체를 돌면 수십 초~몇 분이다. Fluid compute의 Hobby 상한이
 * 300초라 거기에 맞춘다. 실제로는 아래 BUDGET_MS에서 먼저 멈춘다.
 */
export const maxDuration = 300;

/**
 * 이 시간이 지나면 새 회차를 시작하지 않는다.
 *
 * 회차 하나(5명) 안에서도 로아 큐가 분당 한도에 걸리면 최대 1분까지 잠든다. 상한에
 * 딱 맞춰 돌면 그 회차가 중간에 잘리므로 1분을 남긴다. 잘려도 캐릭터마다 따로
 * 저장하므로 거기까지는 남고, 못 한 것은 화면이 열릴 때 도는 자동 갱신(6시간)이
 * 이어 받는다.
 */
const BUDGET_MS = 240_000;

/**
 * 하루 두 번 모든 캐릭터를 전체 갱신한다. `vercel.json`의 `crons`가 부른다.
 *
 * 화면이 열릴 때 도는 자동 갱신(api/sync-stale)은 **누가 편성표를 열어야** 돈다.
 * 아무도 안 여는 날에는 스펙이 그대로 묵고, 열린 순간에는 60명까지만 본다. 캐릭터
 * 관리의 `전체 갱신`을 사람이 눌러야 다 돌던 것을 여기서 대신 한다.
 *
 * Vercel Hobby는 크론 하나가 하루 한 번이 상한이라 **시각이 다른 두 줄**로 건다.
 * 시각도 그 시(hour) 안 어딘가에서 불린다 — 정각을 약속하지 않는다.
 *
 * 로아에서 찾을 수 없는 캐릭터는 이 갱신에서 목록에서 빠진다(characters.ts의
 * refreshCharacter). 이력에 `시스템`으로 남는다.
 *
 * **keep-alive도 겸한다.** Supabase 무료 프로젝트는 7일간 DB 활동이 없으면 정지되는데
 * (CLAUDE.md 2-4), 이 경로가 하루 두 번 DB를 읽고 쓴다. 따로 찌르던 크론을 걷어
 * 크론 수를 Hobby 한도 안에 둔다. 그래서 **인증보다 DB 조회를 먼저 한다** — 비밀이
 * 어긋나 갱신이 거절돼도 깨우는 일만은 한다. 새는 것은 아무것도 없다.
 */
export async function GET(request: NextRequest) {
  const instances = await prisma.instance.findMany({ select: { id: true, slug: true } });

  /*
   * keep-alive와 달리 **비밀이 없으면 열지 않는다.** 누구나 부를 수 있으면 요청 한 번에
   * 로아 키 한도와 함수 실행 시간을 몇 분씩 태울 수 있다. 로컬에서는 비밀 없이 연다.
   * Vercel은 CRON_SECRET이 있으면 크론 요청에 Bearer로 실어 보낸다.
   */
  const secret = process.env.CRON_SECRET;
  if (secret) {
    if (request.headers.get("authorization") !== `Bearer ${secret}`) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ ok: false, reason: "CRON_SECRET이 없습니다" }, { status: 503 });
  }

  const deadline = Date.now() + BUDGET_MS;
  // 이 시각보다 먼저 갱신된 캐릭터가 대상이다. 회차마다 그대로 넘긴다(batchSync.ts와 같다).
  const startedAt = new Date();
  const results = [];

  for (const instance of instances) {
    let synced = 0;
    let failed = 0;
    let removed = 0;
    let remaining: number | null = null;

    while (Date.now() < deadline) {
      const progress = await syncAllBatch(instance.id, startedAt);
      synced += progress.added.length;
      failed += progress.failed.length;
      removed += progress.removed.length;
      remaining = progress.remaining;
      if (progress.remaining === 0) break;
      // 한 회차에서 아무것도 못 했는데 남아 있으면 멈춘다. 무한히 돌 수 있다.
      if (progress.added.length + progress.failed.length + progress.removed.length === 0) break;
    }

    results.push({ slug: instance.slug, synced, failed, removed, remaining });
  }

  return NextResponse.json({ ok: true, at: startedAt.toISOString(), results });
}
