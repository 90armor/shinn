import { describe, expect, it } from "vitest";
import { appError } from "@/lib/appError";
import { AMOUNT_MAX_MINOR_UNITS } from "@/lib/limits";
import { parseAmount, type Money } from "@/lib/money";
import {
  initialSettleFormState,
  initialUndoPaymentFormState,
  newestPaymentId,
  readSettleForm,
  readUndoPaymentForm,
  settleFormError,
  settleToastMessage,
  toAmountFieldValue,
  toSettleFormState,
  toUndoPaymentFormState,
  undoPaymentFormError,
} from "./formState";

function formData(entries: Array<[string, string | Blob]>): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

const VALUES = {
  groupId: "g-1",
  fromId: "m-from",
  toId: "m-to",
  amount: "631192.00",
  lastPaymentId: "s-1",
};

describe("settle form state", () => {
  it("starts with no error and the line's values", () => {
    expect(
      initialSettleFormState("g-1", "m-from", "m-to", "631192.00", "s-1"),
    ).toEqual({ error: null, values: VALUES });
  });

  it("reads the five hidden fields as sent and ignores other keys", () => {
    expect(
      readSettleForm(
        formData([
          ["groupId", "g-1"],
          ["fromId", "m-from"],
          ["toId", "m-to"],
          ["amount", "631192.00"],
          ["lastPaymentId", "s-1"],
          ["createdAt", "2020-01-01"],
        ]),
      ),
    ).toEqual(VALUES);
  });

  it("maps missing fields and file uploads to empty strings", () => {
    expect(
      readSettleForm(
        formData([
          ["groupId", "g-1"],
          ["amount", new Blob(["1"])],
        ]),
      ),
    ).toEqual({
      groupId: "g-1",
      fromId: "",
      toId: "",
      amount: "",
      lastPaymentId: "",
    });
  });

  it("keeps the sent values and the error after a failure", () => {
    const error = appError("VALIDATION", "Invalid input", {
      fromId: "Choose a member of this group",
    });
    expect(toSettleFormState(error, VALUES)).toEqual({
      error,
      values: VALUES,
    });
  });

  it("shows every error at form level (all fields are hidden)", () => {
    const at = (error: Parameters<typeof toSettleFormState>[0]) =>
      settleFormError(toSettleFormState(error, VALUES));

    expect(
      at(
        appError("VALIDATION", "Invalid input", {
          fromId: "Choose a member of this group",
        }),
      ),
    ).toBe("Choose a member of this group");
    expect(
      at(
        appError("VALIDATION", "Invalid input", {
          amount: "Amount must be more than 0",
        }),
      ),
    ).toBe("Amount must be more than 0");
    expect(
      at(appError("VALIDATION", "Invalid input", { _root: "Invalid input" })),
    ).toBe("Invalid input");
    expect(at(appError("NOT_FOUND", "Group not found"))).toBe(
      "Group not found",
    );
    expect(
      at(appError("UNEXPECTED", "Something went wrong. Please try again.")),
    ).toBe("Something went wrong. Please try again.");
  });

  it("shows nothing when there is no error", () => {
    expect(
      settleFormError(initialSettleFormState("g-1", "a", "b", "1.00", "")),
    ).toBeUndefined();
  });
});

describe("a payment that changed since the page loaded", () => {
  const changed = toSettleFormState(
    appError("CONFLICT", "A payment between these two was already recorded"),
    VALUES,
  );

  it("is not an error in the form: the Modal closes and a toast says it", () => {
    expect(changed).toEqual({ error: null, values: VALUES, changed: true });
    expect(settleToastMessage(changed)).toBe(
      "Not saved: a payment between these two was already recorded or undone. Check Payments.",
    );
  });

  it("offers no Undo (no settlementId)", () => {
    expect(changed.settlementId).toBeUndefined();
  });

  it("says Payment marked after a save", () => {
    expect(settleToastMessage({})).toBe("Payment marked");
  });
});

describe("newestPaymentId", () => {
  const paid = (id: string, fromId: string, toId: string) => ({
    id,
    fromId,
    toId,
  });
  // Newest first, as listSettlements returns them.
  const settlements = [
    paid("s-5", "b", "a"), // the opposite direction
    paid("s-4", "a", "c"),
    paid("s-3", "a", "b"),
    paid("s-2", "c", "b"),
    paid("s-1", "a", "b"),
  ];

  it("is the first payment from the payer to the receiver", () => {
    expect(newestPaymentId(settlements, "a", "b")).toBe("s-3");
  });

  it("is empty when that pair has no payment", () => {
    expect(newestPaymentId(settlements, "b", "c")).toBe("");
    expect(newestPaymentId([], "a", "b")).toBe("");
  });
});

describe("toAmountFieldValue (hidden amount: plain number, no separators)", () => {
  it.each<[Money, string]>([
    [{ amount: 3334n, currency: "USD" }, "33.34"],
    // MMK and KHR are whole units: no decimal point at all.
    [{ amount: 631192n, currency: "MMK" }, "631192"],
    [{ amount: 5n, currency: "KHR" }, "5"],
    [{ amount: 1000n, currency: "MMK" }, "1000"],
    [{ amount: 9_999_999_999n, currency: "MMK" }, "9999999999"],
    [{ amount: AMOUNT_MAX_MINOR_UNITS, currency: "USD" }, "9999999999.99"],
  ])("%o -> %j, which parseAmount reads back exactly", (money, expected) => {
    const value = toAmountFieldValue(money);
    expect(value).toBe(expected);
    expect(value).not.toContain(",");
    expect(parseAmount(value, money.currency)).toEqual({
      ok: true,
      value: money,
    });
  });
});

describe("undo payment form state", () => {
  const IDS = { groupId: "g-1", settlementId: "s-1" };

  it("starts with no error and the two hidden ids", () => {
    expect(initialUndoPaymentFormState("g-1", "s-1")).toEqual({
      error: null,
      values: IDS,
    });
  });

  it("reads only the two ids", () => {
    expect(
      readUndoPaymentForm(
        formData([
          ["groupId", "g-1"],
          ["settlementId", "s-1"],
          ["amount", "1"],
        ]),
      ),
    ).toEqual(IDS);
  });

  it("shows every error at form level (it has no visible fields)", () => {
    expect(
      undoPaymentFormError(
        toUndoPaymentFormState(appError("NOT_FOUND", "Payment not found"), IDS),
      ),
    ).toBe("Payment not found");
    expect(
      undoPaymentFormError(
        toUndoPaymentFormState(
          appError("VALIDATION", "Invalid input", {
            settlementId: "Invalid ID",
          }),
          IDS,
        ),
      ),
    ).toBe("Invalid ID");
  });
});
