import Image from "next/image";
import { cookies } from "next/headers";
import Link from "next/link";

import { requireInstance } from "@/lib/instance";
import { requireSession } from "@/lib/session";

import { THEME_COOKIE, toThemeChoice } from "../../theme";
import { AccountMenu } from "./AccountMenu";
import {
  BoardIcon,
  HistoryIcon,
  HomeworkIcon,
  MembersIcon,
  PinTabIcon,
  ScheduleIcon,
} from "./icons";
import { MainScroll } from "./MainScroll";
import { QuickMenu } from "./QuickMenu";
import { SpecViewProvider } from "./SpecViewContext";
import { SPEC_VIEW_COOKIE, toSpecView } from "./specView";
import { TabLink } from "./lastDay";

// Prisma로 DB를 읽으므로 빌드 시점에 미리 굽지 않는다.
export const dynamic = "force-dynamic";

export default async function InstanceLayout({ children, params }: LayoutProps<"/i/[slug]">) {
  const { slug } = await params;
  // 편성표 전체가 이 레이아웃 아래에 있으므로 여기 한 곳이 관문이 된다.
  // 서버 액션은 레이아웃을 거치지 않으니 액션마다 따로 확인한다(actions.ts).
  const session = await requireSession(`/i/${slug}`);
  const instance = await requireInstance(slug);
  // 켜진 버튼을 첫 렌더부터 맞춘다. 루트 레이아웃이 <html>에 박는 값과 같은 쿠키다.
  const jar = await cookies();
  const theme = toThemeChoice(jar.get(THEME_COOKIE)?.value);
  // 칸에 세울 점수. 켜진 칸을 첫 렌더부터 맞춘다(specView.ts).
  const specView = toSpecView(jar.get(SPEC_VIEW_COOKIE)?.value);

  // `remember`가 켜진 탭은 마지막으로 보던 요일로 돌아간다(lastDay.tsx 참조).
  //
  // `short`는 머리글이 한 줄에 안 들어갈 때 대신 서는 이름이다. 긴 이름의 앞머리를
  // 그대로 떼어 쓴다 — 다른 말로 줄이면 넓은 화면에서 외운 이름과 짝이 지어지지 않는다.
  const tabs = [
    { href: `/i/${slug}`, label: "편성표", short: "편성표", icon: <BoardIcon />, remember: true },
    // 편성표를 보다가 "무엇이 다음 주로 넘어가지?"를 확인하는 흐름이라 바로 옆에 둔다.
    {
      href: `/i/${slug}/pinned`,
      label: "고정 현황",
      short: "고정",
      icon: <PinTabIcon />,
      remember: false,
    },
    {
      href: `/i/${slug}/slots`,
      label: "요일표 편집",
      short: "요일표",
      icon: <ScheduleIcon />,
      remember: false,
    },
    // 편성은 칸에서 바로 하므로 여기는 정리용 화면이다. 그래서 뒤로 뺐다.
    {
      href: `/i/${slug}/characters`,
      label: "캐릭터 관리",
      short: "캐릭터",
      icon: <MembersIcon />,
      remember: false,
    },
    // 편성표에 넣은 것이 곧 숙제다. 내 캐릭터만 모아 본다.
    {
      href: `/i/${slug}/homework`,
      label: "숙제 관리",
      short: "숙제",
      icon: <HomeworkIcon />,
      remember: false,
    },
    // 막지 않는 대신 남긴다(CLAUDE.md 3.4). 무엇이 바뀌었는지 보는 곳이다.
    {
      href: `/i/${slug}/history`,
      label: "편집 이력",
      short: "이력",
      icon: <HistoryIcon />,
      remember: false,
    },
  ];

  return (
    /*
      머리줄은 스크롤 밖에 세우고 본문만 안에서 굴린다. 스크롤바가 머리줄 폭을
      건드리지 않아 메뉴를 옮겨도 로고와 탭이 제자리에 있다(MainScroll).

      화면 높이를 dvh로 못박는다. 화면이 스크롤되지 않으므로 모바일 주소창이
      접혔다 펴지는 일이 없어 이 값은 그 자리에서 변하지 않는다.
    */
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="relative z-30 shrink-0 border-b border-border bg-surface">
        {/*
          접지 않는다(flex-nowrap). 접히면 머리줄 키가 두 배가 되고 본문이 그만큼
          아래로 밀린다. 좁아지면 여백부터 줄이고, 그래도 모자라면 탭 줄이 옆으로
          흐른다(nav의 overflow-x). 로고와 계정은 양 끝에 그대로 남는다.
        */}
        <div className="mx-auto flex w-full max-w-6xl items-center gap-x-2 px-3 py-2 min-[54rem]:gap-x-4 min-[54rem]:px-5">
          {/*
            로고는 애니메이션 WebP다. unoptimized가 없으면 Next의 이미지 최적화가
            첫 프레임만 남긴 정지 이미지로 바꿔버린다.
          */}
          <Link href={`/i/${slug}`} className="flex shrink-0 items-center" title={instance.name}>
            <Image
              src="/logo.webp"
              alt={instance.name}
              width={102}
              height={128}
              priority
              unoptimized
              className="h-11 w-auto"
            />
          </Link>

          <nav className="header-nav flex min-w-0 gap-1">
            {tabs.map((tab) => (
              <TabLink
                key={tab.href}
                href={tab.href}
                label={tab.label}
                shortLabel={tab.short}
                icon={tab.icon}
                remember={tab.remember}
              />
            ))}
          </nav>

          <div className="ml-auto shrink-0">
            <AccountMenu
              label={session.label}
              avatarUrl={session.avatarUrl}
              theme={theme}
              specView={specView}
            />
          </div>
        </div>
      </header>

      <MainScroll>
        <SpecViewProvider value={specView}>{children}</SpecViewProvider>
      </MainScroll>

      {/* 어느 화면에서든 같은 자리에 선다. 편성과 상관없이 레이드 중에 꺼내 쓰는 도구다. */}
      <QuickMenu />
    </div>
  );
}
