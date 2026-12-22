import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { restoreDeletedGroup, RestoreGroupButton } from "./RestoreGroupButton";

describe("restoreDeletedGroup (Undo on Group deleted, and Restore group)", () => {
  it("sends the group id, toasts Group restored and says it is back", async () => {
    const showToast = vi.fn();
    const restore = vi.fn<
      (state: unknown, formData: FormData) => Promise<never>
    >(async () => ({ error: null }) as never);
    expect(await restoreDeletedGroup("g1", showToast, restore)).toBe(true);
    expect(restore.mock.calls[0][1].get("groupId")).toBe("g1");
    expect(showToast).toHaveBeenCalledWith("Group restored");
  });

  it("toasts the service's message as an Error: line that stays", async () => {
    const showToast = vi.fn();
    const restore = vi.fn(
      async () =>
        ({
          error: { code: "NOT_FOUND", message: "Can't restore: gone." },
          values: {},
        }) as never,
    );
    expect(await restoreDeletedGroup("g1", showToast, restore)).toBe(false);
    expect(showToast).toHaveBeenCalledWith(
      "Error: Can't restore: gone.",
      "failed",
    );
  });
});

describe("RestoreGroupButton", () => {
  it("says Restore group", () => {
    const html = renderToStaticMarkup(
      createElement(RestoreGroupButton, { groupId: "g1" }),
    );
    expect(html).toContain("Restore group</button>");
  });
});
