"use server";

import { revalidatePath } from "next/cache";

import { findInstance } from "@/lib/instance";
import { parseScoreCut } from "@/lib/scoreCut";
import { type Session, requireSession } from "@/lib/session";
import {
  type SlotInput,
  SlotError,
  archiveSlot,
  createSlot,
  reorderSlots,
  updateSlot,
} from "@/lib/slots";

async function authorize(slug: unknown): Promise<{ instanceId: string; session: Session }> {
  // 레이아웃의 입장 검사를 거치지 않는 경로다. 여기서 다시 확인한다.
  const session = await requireSession();
  if (typeof slug !== "string" || !slug) throw new SlotError("잘못된 요청입니다");
  const instance = await findInstance(slug);
  if (!instance) throw new SlotError("인스턴스를 찾을 수 없습니다");
  return { instanceId: instance.id, session };
}

function toMessage(error: unknown): string {
  if (error instanceof SlotError) return error.message;
  throw error;
}

function readInput(formData: FormData): SlotInput {
  return {
    dayOfWeek: Number(formData.get("dayOfWeek")),
    startTime: String(formData.get("startTime") ?? "").trim(),
    raidName: String(formData.get("raidName") ?? ""),
    difficulty: String(formData.get("difficulty") ?? ""),
    partyMode: formData.get("partyMode") === "1",
    powerCut: parseScoreCut(formData.get("powerCut")),
  };
}

export interface SlotState {
  status: "idle" | "ok" | "error";
  message: string;
}

export async function createSlotAction(
  _prev: SlotState,
  formData: FormData,
): Promise<SlotState> {
  const slug = String(formData.get("slug") ?? "");
  try {
    const { instanceId, session } = await authorize(slug);
    const slot = await createSlot(instanceId, readInput(formData), session.label);
    revalidatePath(`/i/${slug}/slots`);
    revalidatePath(`/i/${slug}`);
    return { status: "ok", message: `${slot.raidName} 추가됨` };
  } catch (error) {
    return { status: "error", message: toMessage(error) };
  }
}

export async function updateSlotAction(
  _prev: SlotState,
  formData: FormData,
): Promise<SlotState> {
  const slug = String(formData.get("slug") ?? "");
  try {
    const { instanceId, session } = await authorize(slug);
    await updateSlot(
      instanceId,
      String(formData.get("slotId") ?? ""),
      readInput(formData),
      session.label,
    );
    revalidatePath(`/i/${slug}/slots`);
    revalidatePath(`/i/${slug}`);
    return { status: "ok", message: "저장됨" };
  } catch (error) {
    return { status: "error", message: toMessage(error) };
  }
}

/** 한 요일 안의 순서를 저장한다. 끌어 놓는 순간 불리므로 폼이 아니라 값으로 받는다. */
export async function reorderSlotsAction(
  slug: string,
  dayOfWeek: number,
  slotIds: string[],
): Promise<SlotState> {
  try {
    const { instanceId, session } = await authorize(slug);
    // 서버 액션의 인자는 요청에서 그대로 온다. 타입은 약속일 뿐이다.
    if (
      !Number.isInteger(dayOfWeek) ||
      !Array.isArray(slotIds) ||
      !slotIds.every((id) => typeof id === "string")
    ) {
      throw new SlotError("잘못된 요청입니다");
    }
    await reorderSlots(instanceId, dayOfWeek, slotIds, session.label);
    revalidatePath(`/i/${slug}/slots`);
    revalidatePath(`/i/${slug}`);
    return { status: "ok", message: "" };
  } catch (error) {
    return { status: "error", message: toMessage(error) };
  }
}

/**
 * 슬롯을 목록에서 내린다. 실제로 지우지 않는다.
 * 지우면 과거 주차의 편성 기록까지 함께 사라진다.
 */
export async function archiveSlotAction(
  _prev: SlotState,
  formData: FormData,
): Promise<SlotState> {
  const slug = String(formData.get("slug") ?? "");
  try {
    const { instanceId, session } = await authorize(slug);
    await archiveSlot(instanceId, String(formData.get("slotId") ?? ""), session.label);
    revalidatePath(`/i/${slug}/slots`);
    revalidatePath(`/i/${slug}`);
    return { status: "ok", message: "목록에서 내렸습니다" };
  } catch (error) {
    return { status: "error", message: toMessage(error) };
  }
}
