import { requireInstance } from "@/lib/instance";
import { listSlots } from "@/lib/slots";
import { compareWeekDay, dayNameFull } from "@/lib/week";

import { SlotForm } from "./SlotForm";
import { SlotList } from "./SlotList";

export const dynamic = "force-dynamic";

export default async function SlotsPage({ params }: PageProps<"/i/[slug]/slots">) {
  const { slug } = await params;
  const instance = await requireInstance(slug);
  const slots = await listSlots(instance.id);

  const byDay = new Map<number, typeof slots>();
  for (const slot of slots) {
    const list = byDay.get(slot.dayOfWeek);
    if (list) list.push(slot);
    else byDay.set(slot.dayOfWeek, [slot]);
  }
  const days = [...byDay.keys()].sort(compareWeekDay);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">요일표 편집</h1>
        <p className="mt-1 text-sm text-text-dim">
          여기서 만든 슬롯은 매주 그대로 유지됩니다. 인원은 화요일 0시에 비워지고,
          화요일 레이드만 수요일 오전 6시까지 남습니다.
        </p>
        <p className="mt-1 text-sm text-text-dim">
          요일을 <b className="font-medium text-text">미정</b>으로 두면 시간을 잡지 않고
          숙제 관리에만 올릴 수 있습니다. 약속 없이 혼자 도는 레이드에 쓰세요.
        </p>
        <p className="mt-1 text-sm text-text-dim">
          줄을 끌어 같은 요일 안에서 순서를 바꿀 수 있습니다. 편성표에도 같은 순서로
          보입니다. 요일을 옮기려면 수정을 눌러 주세요.
        </p>
      </div>

      <section className="rounded border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">레이드 추가</h2>
        <SlotForm slug={slug} />
      </section>

      {slots.length === 0 ? (
        <div className="rounded border border-dashed border-border px-4 py-10 text-center text-sm text-text-dim">
          아직 등록된 레이드가 없습니다. 위에서 추가해 주세요.
        </div>
      ) : (
        <div className="space-y-4">
          {days.map((day) => (
            <section key={day} className="space-y-2">
              <h2 className="flex items-baseline gap-2 text-sm font-semibold">
                {dayNameFull(day)}
                <span className="text-xs text-text-faint tabular">
                  {byDay.get(day)!.length}
                </span>
              </h2>
              <SlotList slug={slug} slots={byDay.get(day)!} />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
