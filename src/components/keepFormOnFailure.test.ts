import { redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  readFormFields,
  readFormList,
  toFormState,
  type FormState,
} from "@/lib/formState";
import { CONNECTION_ERROR, keepFormOnFailure } from "./keepFormOnFailure";
import { toastOnSuccess } from "./Toast";

type Values = { name: string; ids: string[] };
type State = FormState<"name" | "ids", Values>;

const START: State = { error: null, values: { name: "", ids: [] } };
const read = (formData: FormData): Values => ({
  ...readFormFields(formData, ["name"]),
  ids: readFormList(formData, "ids"),
});
const wrap = (action: () => Promise<State>) =>
  keepFormOnFailure<State>(action, (error, formData) =>
    toFormState(error, read(formData)),
  );

function submitted(): FormData {
  const formData = new FormData();
  formData.set("name", " ကိုအောင် ");
  formData.append("ids", "m-1");
  formData.append("ids", "m-2");
  return formData;
}

describe("keepFormOnFailure", () => {
  const log = vi.spyOn(console, "error");
  beforeEach(() => log.mockImplementation(() => {}));
  afterEach(() => log.mockReset());

  it("turns a failed request into the form's error state with every submitted value", async () => {
    const failure = new TypeError("Failed to fetch");
    const state = await wrap(() => Promise.reject(failure))(
      START,
      submitted(),
    ).catch(() => "rejected");
    expect(state).toEqual({
      error: { code: "UNEXPECTED", message: CONNECTION_ERROR },
      values: { name: " ကိုအောင် ", ids: ["m-1", "m-2"] },
    });
    expect(log).toHaveBeenCalledWith(expect.any(String), failure);
  });

  it("says it is not certain, and what to do", () => {
    expect(CONNECTION_ERROR).toBe(
      "Could not confirm this went through. Check your connection and try again. If it keeps failing, reload the page.",
    );
  });

  it("shows no success toast after a failed request", async () => {
    const showToast = vi.fn();
    const state = await toastOnSuccess(
      wrap(() => Promise.reject(new TypeError("Failed to fetch"))),
      "Saved",
      showToast,
    )(START, submitted());
    expect(state.error?.code).toBe("UNEXPECTED");
    expect(showToast).not.toHaveBeenCalled();
  });

  it("returns the action's own state unchanged, and gives it both arguments", async () => {
    const done: State = { error: null, values: { name: "x", ids: [] } };
    const action = vi.fn(async () => done);
    const formData = submitted();
    await expect(wrap(action)(START, formData)).resolves.toBe(done);
    expect(action).toHaveBeenCalledExactlyOnceWith(START, formData);
    expect(log).not.toHaveBeenCalled();
  });

  it("lets a Next.js redirect through", async () => {
    await expect(
      wrap(async () => redirect("/groups/g-1"))(START, submitted()),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(log).not.toHaveBeenCalled();
  });
});
