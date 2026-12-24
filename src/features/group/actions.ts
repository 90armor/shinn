"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import {
  initialDeleteGroupFormState,
  initialRenameGroupFormState,
  readCreateGroupForm,
  readDeleteGroupForm,
  readRenameGroupForm,
  toCreateGroupFormState,
  toDeleteGroupFormState,
  toRenameGroupFormState,
  type CreateGroupFormState,
  type DeleteGroupFormState,
  type RenameGroupFormState,
} from "./formState";
import { groupChanged } from "./groupChange";
import type { GroupOverview } from "./groupOverview";
import {
  createGroup,
  deleteGroup,
  getGroupsOverview,
  getGroupsUpdatedAt,
  renameGroup,
  restoreGroup,
} from "./service";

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

/**
 * Thin: FormData -> service -> form state. NOT_FOUND (already deleted, e.g.
 * in another tab) counts as done. On success there is no refresh() (the page
 * would only turn into the deleted group's) and no redirect(): EditGroupForm first drops the
 * group from this device's recent list, then goes home (router.replace).
 */
export async function deleteGroupAction(
  _prevState: DeleteGroupFormState,
  formData: FormData,
): Promise<DeleteGroupFormState> {
  const values = readDeleteGroupForm(formData);
  const result = await deleteGroup(getDb(), values);
  if (!result.ok && result.error.code !== "NOT_FOUND") {
    return toDeleteGroupFormState(result.error, values);
  }
  return initialDeleteGroupFormState(values.groupId);
}

/**
 * Restore a deleted group: only its id, as delete, so the same form state.
 * refresh() re-renders the page: the deleted group's page becomes the group.
 * On NOT_FOUND too, with the error: someone else restored it (the page then
 * shows it) or its 7 days passed (the 404).
 */
export async function restoreGroupAction(
  _prevState: DeleteGroupFormState,
  formData: FormData,
): Promise<DeleteGroupFormState> {
  const values = readDeleteGroupForm(formData);
  const result = await restoreGroup(getDb(), values);
  if (result.ok || result.error.code === "NOT_FOUND") refresh();
  if (!result.ok) return toDeleteGroupFormState(result.error, values);
  return initialDeleteGroupFormState(values.groupId);
}

/**
 * Read only: a batch of this device's recent group ids -> each group's
 * overview for the home page (summary line, status). The service validates the
 * ids; any failure is `{}`, so the rows show no overview.
 */
export async function groupsOverviewAction(
  ids: unknown,
): Promise<Record<string, GroupOverview>> {
  const result = await getGroupsOverview(getDb(), ids);
  return result.ok ? result.value : {};
}

/**
 * Read only: this device's recent group ids -> when each group last changed
 * (ISO instant), for the dates in the groups lists. Called by RefreshGroupDates on
 * load and when the tab is shown again. The service validates the ids; any
 * failure is `{}`, so the lists keep the dates they have.
 */
export async function groupsUpdatedAtAction(
  ids: unknown,
): Promise<Record<string, string>> {
  const result = await getGroupsUpdatedAt(getDb(), ids);
  if (!result.ok) return {};
  return Object.fromEntries(
    Object.entries(result.value).map(([id, date]) => [id, date.toISOString()]),
  );
}

/**
 * Read only: re-renders the group page if the group changed since what it
 * shows (KeepGroupCurrent's check). refresh() here, not router.refresh() in
 * the browser: when that one's request fails, Next loads the page anew, so a
 * lost connection would replace it. The service validates the id.
 */
export async function refreshIfChangedAction(
  groupId: string,
  shownUpdatedAt: string,
): Promise<void> {
  const lookup = await getGroupsUpdatedAt(getDb(), [groupId]);
  if (groupChanged(lookup, groupId, shownUpdatedAt)) refresh();
}
