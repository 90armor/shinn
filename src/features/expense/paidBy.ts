import type { Me } from "@/features/member/me";

/**
 * Who Paid by starts on in a plain Add expense: the member this device's user
 * said they are ("Who are you?"), or "" (nobody) when that is not known, not
 * answered, hidden, or a member removed since.
 */
export function paidByPreset(
  me: Me | "loading",
  members: readonly { id: string }[],
): string {
  return members.find(({ id }) => id === me)?.id ?? "";
}
