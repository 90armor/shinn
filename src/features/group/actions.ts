"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import {
  initialRenameGroupFormState,
  readCreateGroupForm,
  readRenameGroupForm,
  toCreateGroupFormState,
  toRenameGroupFormState,
  type CreateGroupFormState,
  type RenameGroupFormState,
} from "./formState";
import { createGroup, renameGroup } from "./service";

/** Thin: FormData -> service (which validates) -> redirect or form state. */
export async function createGroupAction(
  _prevState: CreateGroupFormState,
  formData: FormData,
): Promise<CreateGroupFormState> {
  const values = readCreateGroupForm(formData);
  const result = await createGroup(getDb(), values);
  if (!result.ok) return toCreateGroupFormState(result.error, values);

  // redirect() throws to navigate, so it stays outside any try/catch.
  // ?created=1 shows the "save this link" notice; ShareGroup then removes the
  // query from the address bar (docs/decisions.md › Share link).
  redirect(`/groups/${result.value.id}?created=1`);
}

/**
 * Thin: FormData -> service -> form state. On success, refresh() re-renders
 * /groups/[id] (title, tab title, recent-groups entry) in the same response,
 * and the state holds the saved name.
 */
export async function renameGroupAction(
  _prevState: RenameGroupFormState,
  formData: FormData,
): Promise<RenameGroupFormState> {
  const values = readRenameGroupForm(formData);
  const result = await renameGroup(getDb(), values);
  if (!result.ok) return toRenameGroupFormState(result.error, values);

  refresh();
  return initialRenameGroupFormState(result.value.id, result.value.name);
}
