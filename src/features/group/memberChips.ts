import { memberNameKey } from "@/features/member/nameKey";

/** What adding the typed name does: the new chips and the note to show ("" for none). */
export type AddChipResult = { chips: string[]; draft: string; note: string };

/**
 * Adds the trimmed `draft` as a chip. Blank: nothing changes. The same name
 * as a chip by memberNameKey (Add member's rule): refused with a note, the
 * draft kept so it can be fixed. Otherwise the chip is added and the box cleared.
 */
export function addChip(
  chips: readonly string[],
  draft: string,
): AddChipResult {
  const value = draft.trim();
  if (value === "") return { chips: [...chips], draft, note: "" };
  const key = memberNameKey(value);
  if (chips.some((chip) => memberNameKey(chip) === key)) {
    return { chips: [...chips], draft, note: `“${value}” is already added` };
  }
  return { chips: [...chips, value], draft: "", note: "" };
}
