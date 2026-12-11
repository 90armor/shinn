import { describe, expect, it } from "vitest";
import { appError } from "@/lib/appError";
import { fieldError as libFieldError } from "@/lib/formState";
import {
  fieldError,
  formError,
  deleteGroupFormError,
  initialCreateGroupFormState,
  initialDeleteGroupFormState,
  initialRenameGroupFormState,
  readCreateGroupForm,
  readDeleteGroupForm,
  readRenameGroupForm,
  renameGroupFormError,
  toCreateGroupFormState,
  toDeleteGroupFormState,
  toRenameGroupFormState,
  type CreateGroupFormState,
} from "./formState";

function formData(entries: Array<[string, string | Blob]>): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

const values = { name: "Trip", currency: "USD" };

describe("initialCreateGroupFormState", () => {
  it("starts with no error, an empty name and MMK", () => {
    expect(initialCreateGroupFormState).toEqual({
      error: null,
      values: { name: "", currency: "MMK" },
    });
  });
});

describe("readCreateGroupForm", () => {
  it("reads name and currency exactly as typed (no trimming)", () => {
    expect(
      readCreateGroupForm(
        formData([
          ["name", "  Trip  "],
          ["currency", "KHR"],
        ]),
      ),
    ).toEqual({ name: "  Trip  ", currency: "KHR" });
  });

  it("maps missing fields to empty strings", () => {
    expect(readCreateGroupForm(formData([]))).toEqual({
      name: "",
      currency: "",
    });
  });

  it("maps a file upload to an empty string", () => {
    expect(
      readCreateGroupForm(
        formData([
          ["name", new Blob(["x"])],
          ["currency", "MMK"],
        ]),
      ),
    ).toEqual({ name: "", currency: "MMK" });
  });

  it("ignores $ACTION_ keys and unknown fields", () => {
    const result = readCreateGroupForm(
      formData([
        ["$ACTION_ID_abc", ""],
        ["name", "Trip"],
        ["currency", "MMK"],
        ["isAdmin", "true"],
      ]),
    );
    expect(Object.keys(result).sort()).toEqual(["currency", "name"]);
  });
});

describe("toCreateGroupFormState", () => {
  it("keeps field errors and the submitted values for VALIDATION", () => {
    const error = appError("VALIDATION", "Invalid input", {
      name: "Name is required",
    });
    expect(toCreateGroupFormState(error, values)).toEqual({
      error: {
        code: "VALIDATION",
        message: "Invalid input",
        fields: { name: "Name is required" },
      },
      values,
    });
  });

  it("drops fields for non-VALIDATION errors", () => {
    const error = {
      ...appError("UNEXPECTED", "Something went wrong. Please try again."),
      fields: { name: "should not be shown" },
    };
    expect(toCreateGroupFormState(error, values)).toEqual({
      error: {
        code: "UNEXPECTED",
        message: "Something went wrong. Please try again.",
      },
      values,
    });
  });

  it("returns a plain, JSON-serializable object", () => {
    const state = toCreateGroupFormState(
      appError("VALIDATION", "Invalid input", { currency: "Unsupported" }),
      values,
    );
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});

describe("fieldError / formError", () => {
  const validation: CreateGroupFormState = {
    error: appError("VALIDATION", "Invalid input", {
      name: "Name is required",
      currency: "Unsupported currency",
    }),
    values,
  };

  it("returns nothing when there is no error", () => {
    expect(fieldError(initialCreateGroupFormState, "name")).toBeUndefined();
    expect(formError(initialCreateGroupFormState)).toBeUndefined();
  });

  it("returns the message for each invalid field", () => {
    expect(fieldError(validation, "name")).toBe("Name is required");
    expect(fieldError(validation, "currency")).toBe("Unsupported currency");
  });

  it("has no form-level error when every issue is on a visible field", () => {
    expect(formError(validation)).toBeUndefined();
  });

  it("shows VALIDATION issues that are not on a visible field at form level", () => {
    const state: CreateGroupFormState = {
      error: appError("VALIDATION", "Invalid input", {
        _root: "Expected object",
      }),
      values,
    };
    expect(formError(state)).toBe("Expected object");
    expect(fieldError(state, "name")).toBeUndefined();
  });

  it("shows non-VALIDATION errors at form level, never on a field", () => {
    const state: CreateGroupFormState = {
      error: appError("UNEXPECTED", "Something went wrong. Please try again."),
      values,
    };
    expect(formError(state)).toBe("Something went wrong. Please try again.");
    expect(fieldError(state, "name")).toBeUndefined();
  });
});

describe("rename group form", () => {
  const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
  const renameValues = { groupId: GROUP_ID, name: "Bagan" };

  it("starts from the group's current name, with no error", () => {
    expect(initialRenameGroupFormState(GROUP_ID, "Trip")).toEqual({
      error: null,
      values: { groupId: GROUP_ID, name: "Trip" },
    });
  });

  it("reads groupId and name exactly as typed (no trimming)", () => {
    expect(
      readRenameGroupForm(
        formData([
          ["groupId", GROUP_ID],
          ["name", "  Bagan  "],
        ]),
      ),
    ).toEqual({ groupId: GROUP_ID, name: "  Bagan  " });
  });

  it("maps missing fields and file uploads to empty strings, and drops other keys", () => {
    expect(readRenameGroupForm(formData([]))).toEqual({
      groupId: "",
      name: "",
    });
    expect(
      readRenameGroupForm(
        formData([
          ["$ACTION_ID_abc", ""],
          ["groupId", GROUP_ID],
          ["name", new Blob(["x"])],
          ["currency", "USD"],
        ]),
      ),
    ).toEqual({ groupId: GROUP_ID, name: "" });
  });

  it("keeps the submitted values and field errors for VALIDATION", () => {
    const error = appError("VALIDATION", "Invalid input", {
      name: "Name is required",
    });
    const state = toRenameGroupFormState(error, renameValues);
    expect(state).toEqual({ error, values: renameValues });
    expect(libFieldError(state, "name")).toBe("Name is required");
    expect(renameGroupFormError(state)).toBeUndefined();
  });

  it("shows a groupId error and non-VALIDATION errors at form level", () => {
    const badId = toRenameGroupFormState(
      appError("VALIDATION", "Invalid input", { groupId: "Invalid ID" }),
      renameValues,
    );
    expect(renameGroupFormError(badId)).toBe("Invalid ID");

    const notFound = toRenameGroupFormState(
      appError("NOT_FOUND", "Group not found"),
      renameValues,
    );
    expect(renameGroupFormError(notFound)).toBe("Group not found");
    expect(libFieldError(notFound, "name")).toBeUndefined();
  });

  it("has no form-level error when there is no error", () => {
    expect(
      renameGroupFormError(initialRenameGroupFormState(GROUP_ID, "Trip")),
    ).toBeUndefined();
  });
});

describe("delete group form", () => {
  const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";

  it("starts with no error and the group id", () => {
    expect(initialDeleteGroupFormState(GROUP_ID)).toEqual({
      error: null,
      values: { groupId: GROUP_ID },
    });
  });

  it("gives a new object each time, so a finished delete is a new state", () => {
    expect(initialDeleteGroupFormState(GROUP_ID)).not.toBe(
      initialDeleteGroupFormState(GROUP_ID),
    );
  });

  it("reads groupId only; missing or a file is an empty string", () => {
    expect(
      readDeleteGroupForm(
        formData([
          ["$ACTION_ID_abc", ""],
          ["groupId", GROUP_ID],
          ["name", "Trip"],
        ]),
      ),
    ).toEqual({ groupId: GROUP_ID });
    expect(readDeleteGroupForm(formData([]))).toEqual({ groupId: "" });
    expect(
      readDeleteGroupForm(formData([["groupId", new Blob(["x"])]])),
    ).toEqual({ groupId: "" });
  });

  it("shows every error at form level (no visible fields)", () => {
    const values = { groupId: "bad" };
    expect(
      deleteGroupFormError(
        toDeleteGroupFormState(
          appError("VALIDATION", "Invalid input", { groupId: "Invalid ID" }),
          values,
        ),
      ),
    ).toBe("Invalid ID");
    expect(
      deleteGroupFormError(
        toDeleteGroupFormState(
          appError("UNEXPECTED", "Something went wrong. Please try again."),
          values,
        ),
      ),
    ).toBe("Something went wrong. Please try again.");
    expect(
      deleteGroupFormError(initialDeleteGroupFormState(GROUP_ID)),
    ).toBeUndefined();
  });
});
