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
  isCorrected,
  readAddExpenseForm,
  readDeleteExpenseForm,
  readEditExpenseForm,
  repeatExpenseFormValues,
  shareRowValue,
  splitRowField,
  splitRowValue,
  toAddExpenseFormState,
  toDeleteExpenseFormState,
  toEditExpenseFormState,
  type AddExpenseField,
  type AddExpenseFormState,
  type AddExpenseFormValues,
  type EditExpenseFormValues,
  withExpenseId,
} from "./formState";
import { expenseVersion } from "./expenseVersion";
import type { Expense } from "./service";

function formData(entries: Array<[string, string | Blob]>): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

const GROUP_ID = "g-1";

const values: AddExpenseFormValues = {
  groupId: GROUP_ID,
  expenseId: "e-1",
  payerId: "m-1",
  amount: "1,000",
  description: "Taxi",
  date: "2026-12-11",
  timeZone: "Asia/Yangon",
  participantIds: ["m-1", "m-2"],
  splitMode: "equal",
  splitMemberIds: ["m-1", "m-2", "m-3"],
  exactAmounts: ["", "", ""],
  exactNotes: ["", "", ""],
  shareCounts: ["", "", ""],
};

describe("isCorrected", () => {
  const sent: AddExpenseFormValues = {
    ...values,
    splitMode: "exact",
    exactAmounts: ["300", "400", ""],
    exactNotes: ["", "", "tea"],
    shareCounts: ["1", "0", ""],
  };
  const FIELDS: AddExpenseField[] = [
    "amount",
    "description",
    "payerId",
    "splitMode",
    "participantIds",
    "exactAmounts",
    "shareCounts",
    "exactAmounts.0",
    "exactAmounts.2",
    "exactNotes.2",
    "shareCounts.1",
    "date",
    "groupId",
  ];
  const corrected = (change: Partial<AddExpenseFormValues>) =>
    FIELDS.filter((field) => isCorrected(field, sent, { ...sent, ...change }));

  it.each<[string, Partial<AddExpenseFormValues>, AddExpenseField[]]>([
    ["nothing", {}, []],
    [
      "the amount, also in the sum",
      { amount: "700" },
      ["amount", "exactAmounts"],
    ],
    ["the description", { description: "Bus" }, ["description"]],
    ["the payer", { payerId: "m-2" }, ["payerId"]],
    ["the split mode", { splitMode: "equal" }, ["splitMode"]],
    ["one person less", { participantIds: ["m-1"] }, ["participantIds"]],
    ["another person", { participantIds: ["m-1", "m-3"] }, ["participantIds"]],
    [
      "one exact amount",
      { exactAmounts: ["600", "400", ""] },
      ["exactAmounts", "exactAmounts.0"],
    ],
    [
      "a note with no amount",
      { exactNotes: ["", "", ""] },
      ["exactAmounts.2", "exactNotes.2"],
    ],
    [
      "one share",
      { shareCounts: ["1", "2", ""] },
      ["shareCounts", "shareCounts.1"],
    ],
    ["the date, which does not count", { date: "2026-12-10" }, []],
  ])("changed: %s", (_, change, expected) => {
    expect(corrected(change)).toEqual(expected);
  });

  it("keeps an error that the changed field has nothing to do with", () => {
    // "Enter an amount for at least one person": not about the Amount.
    const blank = { ...sent, exactAmounts: ["", "", ""] };
    expect(
      isCorrected("exactAmounts", blank, { ...blank, amount: "700" }),
    ).toBe(false);
    // A row that can't be read: not about its note.
    const unreadable = { ...sent, exactAmounts: ["12,50", "400", ""] };
    const noted = { ...unreadable, exactNotes: ["Latte", "", "tea"] };
    expect(isCorrected("exactAmounts.0", unreadable, noted)).toBe(false);
  });

  it.each(["", "0", "0.00"])("counts the note of an amount of %j", (amount) => {
    const noted = { ...sent, exactAmounts: ["300", "400", amount] };
    const cleared = { ...noted, exactNotes: ["", "", ""] };
    expect(isCorrected("exactAmounts.2", noted, cleared)).toBe(true);
  });

  it("matches the rows by member when the group's members changed", () => {
    const now = {
      splitMemberIds: ["m-3", "m-1", "m-2", "m-4"],
      exactAmounts: ["", "300", "400", ""],
      exactNotes: ["tea", "", "", ""],
      shareCounts: ["", "1", "0", ""],
    };
    expect(corrected(now)).toEqual([]);
    expect(corrected({ ...now, exactAmounts: ["", "300", "700", ""] })).toEqual(
      ["exactAmounts"],
    );
  });
});

describe("withExpenseId", () => {
  const IDS = ["id-1", "id-2"];
  /** The action's form fields as sent, with ids in turn from IDS. */
  function setUp(result: (sent: AddExpenseFormValues) => AddExpenseFormState) {
    const ids = [...IDS];
    const sent: string[] = [];
    const action = withExpenseId(
      async (_, data) => {
        const values = readAddExpenseForm(data);
        sent.push(values.expenseId);
        return result(values);
      },
      () => ids.shift(),
    );
    /** Sends the form as the page does: the hidden id comes from the state. */
    const submit = (state: AddExpenseFormState) =>
      action(state, formData([["expenseId", state.values.expenseId]]));
    return { sent, submit };
  }

  it("keeps the id while the form is tried again", async () => {
    const { sent, submit } = setUp((values) =>
      toAddExpenseFormState(appError("UNEXPECTED", "No"), values),
    );
    await submit(await submit(initialAddExpenseFormState(GROUP_ID)));
    expect(sent).toEqual(["id-1", "id-1"]);
  });

  it("gives the next expense an id of its own", async () => {
    const { sent, submit } = setUp(() => initialAddExpenseFormState(GROUP_ID));
    await submit(await submit(initialAddExpenseFormState(GROUP_ID)));
    expect(sent).toEqual(IDS);
  });

  it("sends a blank id when the browser can't make one", async () => {
    const data = formData([]);
    const state = initialAddExpenseFormState(GROUP_ID);
    await withExpenseId(
      async () => state,
      () => undefined,
    )(state, data);
    expect(data.get("expenseId")).toBe("");
  });
});

describe("add expense form", () => {
  it("starts with no error, the group id and empty fields", () => {
    expect(initialAddExpenseFormState(GROUP_ID)).toEqual({
      error: null,
      values: {
        groupId: GROUP_ID,
        // Blank: made as the form is sent (withExpenseId).
        expenseId: "",
        payerId: "",
        amount: "",
        description: "",
        // Blank: AddExpenseForm fills in the browser's today and time zone
        // (not known here).
        date: "",
        timeZone: "",
        participantIds: [],
        splitMode: "equal",
        splitMemberIds: [],
        exactAmounts: [],
        exactNotes: [],
        shareCounts: [],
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
          ["splitMode", "exact"],
          ["splitMemberIds", "m-1"],
          ["exactAmounts", " 600 "],
          ["exactNotes", " Latte "],
          ["shareCounts", ""],
          ["splitMemberIds", "m-2"],
          ["exactAmounts", ""],
          ["exactNotes", ""],
          ["shareCounts", "2"],
          ["currency", "USD"],
        ]),
      ),
    ).toEqual({
      groupId: GROUP_ID,
      expenseId: "",
      payerId: "m-1",
      amount: " 1,000 ",
      description: " Taxi ",
      date: "2026-12-11",
      timeZone: "Asia/Yangon",
      participantIds: ["m-1", "m-2"],
      splitMode: "exact",
      splitMemberIds: ["m-1", "m-2"],
      exactAmounts: [" 600 ", ""],
      exactNotes: [" Latte ", ""],
      shareCounts: ["", "2"],
    });
  });

  it("maps missing fields to empty values and drops file uploads", () => {
    expect(
      readAddExpenseForm(
        formData([
          ["amount", new Blob(["x"])],
          ["participantIds", new Blob(["x"])],
          ["exactAmounts", new Blob(["x"])],
          ["exactNotes", new Blob(["x"])],
        ]),
      ),
    ).toEqual({
      groupId: "",
      expenseId: "",
      payerId: "",
      amount: "",
      description: "",
      date: "",
      timeZone: "",
      participantIds: [],
      splitMode: "",
      splitMemberIds: [],
      exactAmounts: [],
      exactNotes: [],
      shareCounts: [],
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
        timeZone: "Invalid time zone",
      }),
      values,
    );
    expect(addExpenseFormError(state)).toBe("Invalid time zone");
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

  describe("split", () => {
    const exactValues: AddExpenseFormValues = {
      ...values,
      splitMode: "exact",
      exactAmounts: ["600", "300", ""],
    };
    const stateWith = (fields: Record<string, string>) =>
      toAddExpenseFormState(
        appError("VALIDATION", "Invalid input", fields),
        exactValues,
      );

    it("keeps the mode and every typed row after an error (React resets the form)", () => {
      const state = stateWith({
        exactAmounts: "The amounts add up to 900 MMK, not 1,000 MMK",
      });
      expect(state.values).toEqual(exactValues);
      // The rows are filled back by member id.
      expect(splitRowValue(state.values, "exactAmounts", "m-1")).toBe("600");
      expect(splitRowValue(state.values, "exactAmounts", "m-2")).toBe("300");
      expect(splitRowValue(state.values, "exactAmounts", "m-3")).toBe("");
    });

    it.each([
      ["exactAmounts", "The amounts add up to 900 MMK, not 1,000 MMK"],
      ["shareCounts", "Enter a share for at least one person"],
      ["exactAmounts.2", "Amount cannot be negative"],
      ["shareCounts.0", "Enter a whole number from 1 to 100"],
      ["splitMode", "Choose how to split"],
    ] as const)(
      "shows %s on its field, not at the top",
      (field: AddExpenseField, message) => {
        const state = stateWith({ [field]: message });
        expect(fieldError<AddExpenseField>(state, field)).toBe(message);
        expect(addExpenseFormError(state)).toBeUndefined();
      },
    );

    it("shows a splitMemberIds error at the top (the field is hidden)", () => {
      expect(
        addExpenseFormError(stateWith({ splitMemberIds: "Invalid split" })),
      ).toBe("Invalid split");
    });

    it("shows a row error past the rows that were sent at the top", () => {
      // 3 rows were sent (splitMemberIds); index 999 has no input to show it.
      expect(
        addExpenseFormError(
          stateWith({ "exactAmounts.999": "Amount cannot be negative" }),
        ),
      ).toBe("Amount cannot be negative");
      expect(
        addExpenseFormError(
          stateWith({ "shareCounts.3": "Enter a whole number from 1 to 100" }),
        ),
      ).toBe("Enter a whole number from 1 to 100");
    });

    it("splitRowValue: a member who was not sent, or a short list, gives a blank row", () => {
      expect(splitRowValue(exactValues, "exactAmounts", "m-9")).toBe("");
      expect(
        splitRowValue(
          { ...exactValues, shareCounts: [] },
          "shareCounts",
          "m-1",
        ),
      ).toBe("");
    });

    it("splitRowField: the member's index in the sent ids, per list; none when not sent", () => {
      const sent = { splitMemberIds: ["m-3", "m-1", "m-2"] };
      expect(splitRowField(sent, "exactAmounts", "m-1")).toBe("exactAmounts.1");
      expect(splitRowField(sent, "shareCounts", "m-2")).toBe("shareCounts.2");
      expect(splitRowField(sent, "exactAmounts", "m-3")).toBe("exactAmounts.0");
      expect(splitRowField(sent, "exactAmounts", "m-9")).toBeUndefined();
    });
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

describe("shareRowValue", () => {
  const rows = (over: Partial<AddExpenseFormValues>) => {
    const sent = { ...values, ...over };
    return ["m-1", "m-2", "m-3"].map((id) => shareRowValue(sent, id));
  };

  it("starts each person sharing at 1 when the split is not by shares", () => {
    // Add expense and an equal expense: no rows yet.
    const none = { splitMemberIds: [], shareCounts: [] };
    expect(rows(none)).toEqual(["1", "1", ""]);
    // An exact expense lists its people, with no shares.
    expect(rows({ splitMode: "exact" })).toEqual(["1", "1", ""]);
  });

  it("keeps the shares sent or saved, blanks too, by member id", () => {
    const sent = {
      splitMemberIds: ["m-3", "m-1", "m-2"],
      shareCounts: ["2", "", "x"],
    };
    for (const splitMode of ["shares", "equal", "exact"]) {
      expect(rows({ ...sent, splitMode })).toEqual(["", "x", "2"]);
    }
  });

  it("does not refill a Shares split sent with every share blank", () => {
    expect(rows({ splitMode: "shares" })).toEqual(["", "", ""]);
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
    split: { mode: "equal", participantIds: ["m-1", "m-2"] },
  };
  const editValues: EditExpenseFormValues = {
    ...values,
    expenseId: "e-1",
    basedOn: "v",
  };

  it("starts from the expense: amount with commas, date, payer, participants", () => {
    expect(initialEditExpenseFormState(GROUP_ID, EXPENSE)).toEqual({
      error: null,
      values: {
        groupId: GROUP_ID,
        expenseId: "e-1",
        basedOn: expenseVersion({
          payerId: "m-2",
          amount: 63119250n,
          description: "Dinner",
          date: "2026-12-05",
          split: EXPENSE.split,
        }),
        payerId: "m-2",
        // With commas, as the field shows them while typing.
        amount: "631,192.50",
        description: "Dinner",
        date: "2026-12-05",
        // Blank: ExpenseItem sends the browser's time zone.
        timeZone: "",
        participantIds: ["m-1", "m-2"],
        splitMode: "equal",
        splitMemberIds: [],
        exactAmounts: [],
        exactNotes: [],
        shareCounts: [],
      },
    });
  });

  it("starts an exact expense from its amounts (with commas), matched by member id", () => {
    const state = initialEditExpenseFormState(GROUP_ID, {
      ...EXPENSE,
      split: {
        mode: "exact",
        parts: [
          { participantId: "m-1", value: 63000000n, note: "Latte" },
          { participantId: "m-2", value: 119250n, note: null },
        ],
      },
    });
    expect(state.values).toMatchObject({
      splitMode: "exact",
      participantIds: ["m-1", "m-2"],
      splitMemberIds: ["m-1", "m-2"],
      exactAmounts: ["630,000.00", "1,192.50"],
      exactNotes: ["Latte", ""],
      shareCounts: ["", ""],
    });
    expect(splitRowValue(state.values, "exactAmounts", "m-2")).toBe("1,192.50");
    expect(splitRowValue(state.values, "exactNotes", "m-1")).toBe("Latte");
  });

  it("starts a shares expense from its share counts", () => {
    const state = initialEditExpenseFormState(GROUP_ID, {
      ...EXPENSE,
      split: {
        mode: "shares",
        parts: [
          { participantId: "m-1", value: 2n },
          { participantId: "m-2", value: 1n },
        ],
      },
    });
    expect(state.values).toMatchObject({
      splitMode: "shares",
      splitMemberIds: ["m-1", "m-2"],
      exactAmounts: ["", ""],
      exactNotes: ["", ""],
      shareCounts: ["2", "1"],
    });
  });

  it("starts a missing description as an empty field", () => {
    expect(
      initialEditExpenseFormState(GROUP_ID, { ...EXPENSE, description: null })
        .values.description,
    ).toBe("");
  });

  it("repeats an expense as Add expense values: its id blank, dated today", () => {
    const values = repeatExpenseFormValues(
      GROUP_ID,
      {
        ...EXPENSE,
        split: {
          mode: "exact",
          parts: [
            { participantId: "m-1", value: 400000n, note: "Latte" },
            { participantId: "m-2", value: 62719250n, note: null },
          ],
        },
      },
      "2026-12-17",
    );
    expect(values).toEqual({
      groupId: GROUP_ID,
      expenseId: "",
      payerId: "m-2",
      amount: "631,192.50",
      description: "Dinner",
      date: "2026-12-17",
      timeZone: "",
      participantIds: ["m-1", "m-2"],
      splitMode: "exact",
      splitMemberIds: ["m-1", "m-2"],
      exactAmounts: ["4,000.00", "627,192.50"],
      exactNotes: ["Latte", ""],
      shareCounts: ["", ""],
    });
    expect(values).not.toHaveProperty("basedOn");
  });

  it("reads the expense id too, as typed", () => {
    expect(
      readEditExpenseForm(
        formData([
          ["groupId", GROUP_ID],
          ["expenseId", "e-1"],
          ["basedOn", "v"],
          ["payerId", "m-1"],
          ["amount", " 1,000 "],
          ["description", " Taxi "],
          ["date", "2026-12-11"],
          ["timeZone", "Asia/Yangon"],
          ["participantIds", "m-1"],
          ["participantIds", "m-2"],
          ["splitMode", "shares"],
          ["splitMemberIds", "m-1"],
          ["shareCounts", "3"],
          ["exactAmounts", ""],
          ["extra", "x"],
        ]),
      ),
    ).toEqual({
      groupId: GROUP_ID,
      expenseId: "e-1",
      basedOn: "v",
      payerId: "m-1",
      amount: " 1,000 ",
      description: " Taxi ",
      date: "2026-12-11",
      timeZone: "Asia/Yangon",
      participantIds: ["m-1", "m-2"],
      splitMode: "shares",
      splitMemberIds: ["m-1"],
      exactAmounts: [""],
      exactNotes: [],
      shareCounts: ["3"],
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

  it("shows a row error under its row and one past the sent rows at the top", () => {
    const rowError = (key: string) =>
      editExpenseFormError(
        toEditExpenseFormState(
          appError("VALIDATION", "Invalid input", { [key]: "Bad row" }),
          editValues,
        ),
      );
    expect(rowError("shareCounts.2")).toBeUndefined();
    expect(rowError("shareCounts.3")).toBe("Bad row");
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
