import type { AppError } from "@/lib/appError";
import {
  fieldError as libFieldError,
  formError as libFormError,
  readFormFields,
  readFormList,
  toFormState,
  type FormState,
} from "@/lib/formState";

/** Form fields, in display order. Field errors for any other key show at form level. */
export const CREATE_GROUP_FIELDS = ["name", "currency", "members"] as const;
export type CreateGroupField = (typeof CREATE_GROUP_FIELDS)[number];

/**
 * Raw strings as the user typed them, so a failed submit can redisplay them.
 * `members`: every entry of the chips field (chips, then its text box), in order.
 */
export type CreateGroupFormValues = {
  name: string;
  currency: string;
  members: string[];
};

/** Serializable state shared by the server action and the form. */
export type CreateGroupFormState = FormState<
  CreateGroupField,
  CreateGroupFormValues
>;

export const initialCreateGroupFormState: CreateGroupFormState = {
  error: null,
  values: { name: "", currency: "MMK", members: [] },
};

/** FormData -> plain values. Missing or non-text entries become "" (members: dropped). No trimming: validation is the service's job. */
export function readCreateGroupForm(formData: FormData): CreateGroupFormValues {
  return {
    ...readFormFields(formData, ["name", "currency"] as const),
    members: readFormList(formData, "members"),
  };
}

/** Service error -> form state. Only VALIDATION errors carry field messages. */
export function toCreateGroupFormState(
  error: AppError,
  values: CreateGroupFormValues,
): CreateGroupFormState {
  return toFormState(error, values);
}

export function fieldError(
  state: CreateGroupFormState,
  field: CreateGroupField,
): string | undefined {
  return libFieldError(state, field);
}

/** Message for the top of the form: non-field errors, or VALIDATION issues no field shows. */
export function formError(state: CreateGroupFormState): string | undefined {
  return libFormError(state, CREATE_GROUP_FIELDS);
}

// ---- Rename group: hidden groupId + visible name ----

/** Fields read from the form. Only `name` is shown; a groupId error shows at form level. */
export const RENAME_GROUP_FIELDS = ["groupId", "name"] as const;
const RENAME_GROUP_VISIBLE_FIELDS = ["name"] as const;
export type RenameGroupField = (typeof RENAME_GROUP_FIELDS)[number];
export type RenameGroupFormValues = Record<RenameGroupField, string>;
export type RenameGroupFormState = FormState<RenameGroupField>;

/** Starts from the saved name; also the state after a successful rename. */
export function initialRenameGroupFormState(
  groupId: string,
  name: string,
): RenameGroupFormState {
  return { error: null, values: { groupId, name } };
}

export function readRenameGroupForm(formData: FormData): RenameGroupFormValues {
  return readFormFields(formData, RENAME_GROUP_FIELDS);
}

export function toRenameGroupFormState(
  error: AppError,
  values: RenameGroupFormValues,
): RenameGroupFormState {
  return toFormState(error, values);
}

export function renameGroupFormError(
  state: RenameGroupFormState,
): string | undefined {
  return libFormError(state, RENAME_GROUP_VISIBLE_FIELDS);
}

// ---- Delete group: hidden groupId only, every error at form level ----

export const DELETE_GROUP_FIELDS = ["groupId"] as const;
export type DeleteGroupField = (typeof DELETE_GROUP_FIELDS)[number];
export type DeleteGroupFormValues = Record<DeleteGroupField, string>;
export type DeleteGroupFormState = FormState<DeleteGroupField>;

/**
 * Also the state after a successful delete: a new object each call, so the
 * form sees a finished submit with no error (and then leaves the page).
 */
export function initialDeleteGroupFormState(
  groupId: string,
): DeleteGroupFormState {
  return { error: null, values: { groupId } };
}

export function readDeleteGroupForm(formData: FormData): DeleteGroupFormValues {
  return readFormFields(formData, DELETE_GROUP_FIELDS);
}

export function toDeleteGroupFormState(
  error: AppError,
  values: DeleteGroupFormValues,
): DeleteGroupFormState {
  return toFormState(error, values);
}

export function deleteGroupFormError(
  state: DeleteGroupFormState,
): string | undefined {
  return libFormError(state, []);
}
