import { z } from "zod";
import { memberNameKey } from "@/features/member/schema";
import {
  GROUP_NAME_MAX_LENGTH,
  MEMBER_NAME_MAX_LENGTH,
  PARTICIPANTS_MAX,
} from "@/lib/limits";
import { currencyCodeSchema, idSchema, nameSchema } from "@/lib/validation";

const memberNameSchema = nameSchema(MEMBER_NAME_MAX_LENGTH);
const TOO_MANY_MEMBERS = `At most ${PARTICIPANTS_MAX} members`;

/** A name in an error message: the first 20 characters, so a huge one can't flood the form. */
function quoted(name: string): string {
  const chars = Array.from(name);
  return `“${chars.slice(0, 20).join("")}${chars.length > 20 ? "…" : ""}”`;
}

/**
 * The members typed on Create group, in order. Blank entries are dropped (the
 * chips field also posts its text box, often empty). Each name follows Add
 * member's rule; at most PARTICIPANTS_MAX (an expense can't have more), and
 * no name twice by memberNameKey (Add member's "same name" rule). Optional:
 * a group may start with no members.
 */
const createMembersSchema = z
  .array(z.string())
  // Backstop before any name is parsed: the chips plus one text box.
  .max(PARTICIPANTS_MAX + 1, { message: TOO_MANY_MEMBERS, abort: true })
  .transform((raw, ctx) => {
    const names: string[] = [];
    const keys = new Set<string>();
    for (const entry of raw) {
      if (entry.trim() === "") continue;
      const parsed = memberNameSchema.safeParse(entry);
      if (!parsed.success) {
        ctx.addIssue({
          code: "custom",
          message: `${quoted(entry.trim())}: ${parsed.error.issues[0].message}`,
        });
        return z.NEVER;
      }
      const key = memberNameKey(parsed.data);
      if (keys.has(key)) {
        ctx.addIssue({
          code: "custom",
          message: `${quoted(parsed.data)} is in the list twice`,
        });
        return z.NEVER;
      }
      keys.add(key);
      names.push(parsed.data);
    }
    if (names.length > PARTICIPANTS_MAX) {
      ctx.addIssue({ code: "custom", message: TOO_MANY_MEMBERS });
      return z.NEVER;
    }
    return names;
  });

export const createGroupSchema = z.object({
  name: nameSchema(GROUP_NAME_MAX_LENGTH),
  currency: currencyCodeSchema,
  members: createMembersSchema.optional(),
});

/** What callers may send (untrusted, before parsing). */
export type CreateGroupInput = z.input<typeof createGroupSchema>;
/** What the service stores (trimmed name, supported currency). */
export type CreateGroupData = z.output<typeof createGroupSchema>;

/** Same name rule as create. No currency: a group's currency never changes. */
export const renameGroupSchema = z.object({
  groupId: idSchema,
  name: nameSchema(GROUP_NAME_MAX_LENGTH),
});

export type RenameGroupInput = z.input<typeof renameGroupSchema>;

export const deleteGroupSchema = z.object({ groupId: idSchema });

export type DeleteGroupInput = z.input<typeof deleteGroupSchema>;
