import { z } from "zod";
import { MEMBER_NAME_MAX_LENGTH } from "@/lib/limits";
import { idSchema, nameSchema } from "@/lib/validation";

/** No nameKey here: zod drops unknown keys, so a client-sent key never reaches the service. */
export const addMemberSchema = z.object({
  groupId: idSchema,
  name: nameSchema(MEMBER_NAME_MAX_LENGTH),
});

export const removeMemberSchema = z.object({
  groupId: idSchema,
  memberId: idSchema,
});

/** What callers may send (untrusted, before parsing). */
export type AddMemberInput = z.input<typeof addMemberSchema>;
export type RemoveMemberInput = z.input<typeof removeMemberSchema>;
export type RenameMemberInput = z.input<typeof renameMemberSchema>;

export { memberNameKey } from "./nameKey";

/** No nameKey here either: the service computes it from the new name. */
export const renameMemberSchema = z.object({
  groupId: idSchema,
  memberId: idSchema,
  name: nameSchema(MEMBER_NAME_MAX_LENGTH),
});
