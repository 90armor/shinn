import { describe, expect, it } from "vitest";
import { appError } from "@/lib/appError";
import { fieldError } from "@/lib/formState";
import {
  addExpenseFormError,
  deleteExpenseFormError,
  editExpenseFormError,
  initialAddExpenseFormState,
  initialDeleteExpenseFormState,
  initialEditExpenseFormState,
  readAddExpenseForm,
  readDeleteExpenseForm,
  readEditExpenseForm,
  toAddExpenseFormState,
  toDeleteExpenseFormState,
  toEditExpenseFormState,
  type AddExpenseFormState,
  type AddExpenseFormValues,
  type EditExpenseFormValues,
} from "./formState";
import type { Expense } from "./service";

function formData(entries: Array<[string, string | Blob]>): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

const GROUP_ID = "g-1";

const values: AddExpenseFormValues = {
  groupId: GROUP_ID,
  payerId: "m-1",
  amount: "1,000",
  description: "Taxi",
  date: "2026-12-11",
  timeZone: "Asia/Yangon",
  participantIds: ["m-1", "m-2"],
};

describe("add expense form", () => {
  it("starts with no error, the group id and empty fields", () => {
    expect(initialAddExpenseFormState(GROUP_ID)).toEqual({
      error: null,
      values: {
        groupId: GROUP_ID,
        payerId: "",
        amount: "",
        description: "",
        // Blank: AddExpenseForm fills in the browser's today and time zone
        // (not known here).
        date: "",
        timeZone: "",
        participantIds: [],
      },
    });
  });

  it("reads every field as typed, all checked participants, and ignores other keys", () => {
    expect(
      readAddExpenseForm(
        formData([
          ["$ACTION_ID_abc", ""],
          ["groupId", GROUP_ID],
          ["payerId", "m-1"],
          ["amount", " 1,000 "],
          ["description", " Taxi "],
          ["date", "2026-12-11"],
          ["timeZone", "Asia/Yangon"],
          ["participantIds", "m-1"],
          ["participantIds", "m-2"],
          ["currency", "USD"],
        ]),
      ),
    ).toEqual({
      groupId: GROUP_ID,
      payerId: "m-1",
      amount: " 1,000 ",
      description: " Taxi ",
      date: "2026-12-11",
      timeZone: "Asia/Yangon",
      participantIds: ["m-1", "m-2"],
    });
  });

  it("maps missing fields to empty values and drops file uploads", () => {
    expect(
      readAddExpenseForm(
        formData([
          ["amount", new Blob(["x"])],
          ["participantIds", new Blob(["x"])],
        ]),
      ),
    ).toEqual({
      groupId: "",
      payerId: "",
      amount: "",
      description: "",
      date: "",
      timeZone: "",
      participantIds: [],
    });
  });

  it("keeps the submitted values and field errors after a VALIDATION error", () => {
    const state = toAddExpenseFormState(
      appError("VALIDATION", "Invalid input", {
        amount: "Amount must be more than 0",
        participantIds: "Choose at least one person",
      }),
      values,
    );

    expect(state.values).toEqual(values);
    expect(fieldError(state, "amount")).toBe("Amount must be more than 0");
    expect(fieldError(state, "participantIds")).toBe(
      "Choose at least one person",
    );
    expect(addExpenseFormError(state)).toBeUndefined();
  });

  it("shows a date error on the date field, not at the top", () => {
    const state = toAddExpenseFormState(
      appError("VALIDATION", "Invalid input", { date: "Choose a date" }),
      { ...values, date: "" },
    );
    expect(fieldError(state, "date")).toBe("Choose a date");
    expect(addExpenseFormError(state)).toBeUndefined();
  });

  it("shows a timeZone error at form level (the field is hidden)", () => {
    const state = toAddExpenseFormState(
      appError("VALIDATION", "Invalid input", {
        timeZone: "Unknown time zone. Reload the page and try again.",
      }),
      values,
    );
    expect(addExpenseFormError(state)).toBe(
      "Unknown time zone. Reload the page and try again.",
    );
  });

  it("shows a groupId error at form level (the field is hidden)", () => {
    const state = toAddExpenseFormState(
      appError("VALIDATION", "Invalid input", { groupId: "Invalid ID" }),
      values,
    );
    expect(addExpenseFormError(state)).toBe("Invalid ID");
  });

  it("shows a per-item participant error at form level", () => {
    const state = toAddExpenseFormState(
      appError("VALIDATION", "Invalid input", {
        "participantIds.0": "Choose at least one person",
      }),
      values,
    );
    expect(addExpenseFormError(state)).toBe("Choose at least one person");
  });

  it.each([
    ["NOT_FOUND", "Group not found"],
    ["UNEXPECTED", "Something went wrong. Please try again."],
  ] as const)("shows %s at form level, never on a field", (code, message) => {
    const state: AddExpenseFormState = toAddExpenseFormState(
      appError(code, message),
      values,
    );
    expect(addExpenseFormError(state)).toBe(message);
    expect(fieldError(state, "amount")).toBeUndefined();
  });
});

describe("edit expense form", () => {
  const EXPENSE: Expense = {
    id: "e-1",
    description: "Dinner",
    date: "2026-12-05",
    amount: { amount: 63119250n, currency: "USD" },
    payer: { id: "m-2", name: "Bo Bo" },
    participants: [
      { id: "m-1", name: "Aung" },
      { id: "m-2", name: "Bo Bo" },
    ],
  };
  const editValues: EditExpenseFormValues = {
    ...values,
    expenseId: "e-1",
  };

  it("starts from the expense: plain decimal amount, date, payer, participants", () => {
    expect(initialEditExpenseFormState(GROUP_ID, EXPENSE)).toEqual({
      error: null,
      values: {
        groupId: GROUP_ID,
        expenseId: "e-1",
        payerId: "m-2",
        // No thousands separators, so parseAmount reads it back exactly.
        amount: "631192.50",
        description: "Dinner",
        date: "2026-12-05",
        // Blank: EditExpenseForm sends the browser's time zone.
        timeZone: "",
        participantIds: ["m-1", "m-2"],
      },
    });
  });

  it("starts a missing description as an empty field", () => {
    expect(
      initialEditExpenseFormState(GROUP_ID, { ...EXPENSE, description: null })
        .values.description,
    ).toBe("");
  });

  it("reads the expense id too, as typed", () => {
    expect(
      readEditExpenseForm(
        formData([
          ["groupId", GROUP_ID],
          ["expenseId", "e-1"],
          ["payerId", "m-1"],
          ["amount", " 1,000 "],
          ["description", " Taxi "],
          ["date", "2026-12-11"],
          ["timeZone", "Asia/Yangon"],
          ["participantIds", "m-1"],
          ["participantIds", "m-2"],
          ["extra", "x"],
        ]),
      ),
    ).toEqual({
      groupId: GROUP_ID,
      expenseId: "e-1",
      payerId: "m-1",
      amount: " 1,000 ",
      description: " Taxi ",
      date: "2026-12-11",
      timeZone: "Asia/Yangon",
      participantIds: ["m-1", "m-2"],
    });
  });

  it("keeps field errors on fields and the values after VALIDATION", () => {
    const state = toEditExpenseFormState(
      appError("VALIDATION", "Invalid input", {
        amount: "Amount must be more than 0",
      }),
      editValues,
    );
    expect(state.values).toEqual(editValues);
    expect(fieldError(state, "amount")).toBe("Amount must be more than 0");
    expect(editExpenseFormError(state)).toBeUndefined();
  });

  it("shows a date error on the date field, not at the top", () => {
    const state = toEditExpenseFormState(
      appError("VALIDATION", "Invalid input", { date: "Choose a date" }),
      editValues,
    );
    expect(fieldError(state, "date")).toBe("Choose a date");
    expect(editExpenseFormError(state)).toBeUndefined();
  });

  it.each([
    [
      appError("VALIDATION", "Invalid input", { expenseId: "Invalid ID" }),
      "Invalid ID",
    ],
    [appError("NOT_FOUND", "Expense not found"), "Expense not found"],
    [
      appError("UNEXPECTED", "Something went wrong. Please try again."),
      "Something went wrong. Please try again.",
    ],
  ])(
    "shows hidden-field and non-field errors at form level (%#)",
    (error, message) => {
      expect(
        editExpenseFormError(toEditExpenseFormState(error, editValues)),
      ).toBe(message);
    },
  );
});

describe("delete expense form", () => {
  it("starts with no error and the two hidden ids", () => {
    expect(initialDeleteExpenseFormState(GROUP_ID, "e-1")).toEqual({
      error: null,
      values: { groupId: GROUP_ID, expenseId: "e-1" },
    });
  });

  it("reads only the two ids", () => {
    expect(
      readDeleteExpenseForm(
        formData([
          ["groupId", GROUP_ID],
          ["expenseId", "e-1"],
          ["amount", "1"],
        ]),
      ),
    ).toEqual({ groupId: GROUP_ID, expenseId: "e-1" });
  });

  it("shows every error at form level (it has no visible fields)", () => {
    const ids = { groupId: GROUP_ID, expenseId: "e-1" };
    expect(
      deleteExpenseFormError(
        toDeleteExpenseFormState(
          appError("NOT_FOUND", "Expense not found"),
          ids,
        ),
      ),
    ).toBe("Expense not found");
    expect(
      deleteExpenseFormError(
        toDeleteExpenseFormState(
          appError("VALIDATION", "Invalid input", { expenseId: "Invalid ID" }),
          ids,
        ),
      ),
    ).toBe("Invalid ID");
  });
});
