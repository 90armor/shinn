import { describe, expect, it } from "vitest";
import { appError } from "@/lib/appError";
import { AMOUNT_MAX_MINOR_UNITS } from "@/lib/limits";
import { parseAmount, type Money } from "@/lib/money";
import {
  initialUndoPaymentFormState,
  newestPaymentId,
  readSettleForm,
  readUndoPaymentForm,
  settleToastMessage,
  toAmountFieldValue,
  toSettleFormState,
  toUndoPaymentFormState,
  type SettleLine,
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
  lineAmount: "",
};

const LINE: SettleLine = {
  from: { name: "Bo Bo" },
  to: { name: "Aung" },
  amount: { amount: 30_000n, currency: "MMK" },
};

describe("settle form state", () => {
  it("reads the fields as sent and ignores other keys", () => {
    expect(
      readSettleForm(
        formData([
          ["groupId", "g-1"],
          ["fromId", "m-from"],
          ["toId", "m-to"],
          ["amount", "631192.00"],
          ["lastPaymentId", "s-1"],
          ["lineAmount", "700000.00"],
          ["createdAt", "2020-01-01"],
        ]),
      ),
    ).toEqual({ ...VALUES, lineAmount: "700000.00" });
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
      // As Mark as paid sends: no limit.
      lineAmount: "",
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

  it("says every error in the toast, after the payment it is about (all fields are hidden)", () => {
    const at = (error: Parameters<typeof toSettleFormState>[0]) =>
      settleToastMessage(toSettleFormState(error, VALUES), LINE);

    expect(
      at(
        appError("VALIDATION", "Invalid input", {
          fromId: "Choose a member of this group",
        }),
      ),
    ).toBe("Error: Bo Bo pays Aung 30,000 MMK. Choose a member of this group");
    expect(
      at(
        appError("VALIDATION", "Invalid input", {
          amount: "Amount must be more than 0",
        }),
      ),
    ).toBe("Error: Bo Bo pays Aung 30,000 MMK. Amount must be more than 0");
    expect(
      at(appError("VALIDATION", "Invalid input", { _root: "Invalid input" })),
    ).toBe("Error: Bo Bo pays Aung 30,000 MMK. Invalid input");
    expect(at(appError("NOT_FOUND", "Group not found"))).toBe(
      "Error: Bo Bo pays Aung 30,000 MMK. Group not found",
    );
    expect(
      at(appError("UNEXPECTED", "Something went wrong. Please try again.")),
    ).toBe(
      "Error: Bo Bo pays Aung 30,000 MMK. Something went wrong. Please try again.",
    );
  });
});

describe("a payment that changed since the page loaded", () => {
  const changed = toSettleFormState(
    appError("CONFLICT", "A payment between these two was already recorded"),
    VALUES,
  );

  it("is not an error: the toast says nothing was saved, and between whom", () => {
    expect(changed).toEqual({ error: null, values: VALUES, changed: true });
    expect(settleToastMessage(changed, LINE)).toBe(
      "Not saved: a payment between Bo Bo and Aung was already recorded or undone. Check Payments.",
    );
  });

  it("offers no Undo (no settlementId)", () => {
    expect(changed.settlementId).toBeUndefined();
  });

  it("says who paid whom how much after a save", () => {
    expect(settleToastMessage({ error: null, values: VALUES }, LINE)).toBe(
      "Bo Bo paid Aung 30,000 MMK",
    );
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
