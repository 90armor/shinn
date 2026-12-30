import { describe, expect, it } from "vitest";
import { buttonClassName } from "./Button";

function classes(value: string): string[] {
  return value.split(" ");
}

describe("buttonClassName", () => {
  it("defaults to primary, md, with a focus ring", () => {
    const value = classes(buttonClassName());
    expect(value).toContain("bg-primary");
    expect(value).toContain("min-h-11");
    expect(value).toContain("focus-visible:outline-focus");
  });

  it("applies the variant and size", () => {
    const value = classes(buttonClassName({ variant: "danger", size: "lg" }));
    expect(value).toContain("bg-danger");
    expect(value).toContain("min-h-12");
    expect(value).not.toContain("bg-primary");
    expect(value).not.toContain("min-h-11");
  });

  // `enabled:` is `:enabled`, which an <a> never matches, so links styled with
  // buttonClassName() got no hover. `not-disabled:` is `:not(:disabled)`:
  // it matches links and enabled buttons, but still skips a disabled <button>.
  it.each([
    "primary",
    "secondary",
    "ghost",
    "danger",
    "danger-soft",
    "glass",
    "in-glass",
  ] as const)(
    "gives the %s variant a hover that also matches links",
    (variant) => {
      const hover = classes(buttonClassName({ variant })).filter((c) =>
        c.includes("hover:"),
      );
      expect(hover.length).toBeGreaterThan(0);
      for (const c of hover) expect(c).toMatch(/^not-disabled:hover:/);
    },
  );

  // Secondary is a grey fill (button, stronger than a field) with no border, so a row of
  // Rename / Remove / Mark as paid does not draw bright outlines in dark.
  it("draws secondary as a grey fill with an edge only in forced colors", () => {
    const value = classes(buttonClassName({ variant: "secondary" }));
    expect(value).toContain("bg-button");
    expect(value).toContain("not-disabled:hover:bg-button-hover");
    expect(value).toContain("forced-colors:border");
    expect(value).not.toContain("border");
    expect(value).not.toContain("border-border-strong");
  });

  // Opens a confirmation (Delete…): reads as danger, but stays quieter than the
  // solid danger button that really deletes.
  it("draws danger-soft as danger text on a soft fill, not the solid fill", () => {
    const value = classes(buttonClassName({ variant: "danger-soft" }));
    expect(value).toEqual(
      expect.arrayContaining([
        "bg-danger-subtle",
        "text-danger",
        "forced-colors:border",
      ]),
    );
    expect(value).not.toContain("bg-danger");
  });

  it("draws size icon as a 44px circle, text sizes as full-round pills", () => {
    const icon = classes(buttonClassName({ variant: "quiet", size: "icon" }));
    expect(icon).toEqual(expect.arrayContaining(["size-11", "rounded-full"]));
    expect(classes(buttonClassName())).toContain("rounded-full");
    expect(classes(buttonClassName({ size: "lg" }))).toContain("rounded-full");
  });

  it("draws glass, floating over the page, as a 48px circle for an icon", () => {
    const value = classes(
      buttonClassName({ variant: "glass", size: "icon-lg" }),
    );
    expect(value).toEqual(
      expect.arrayContaining(["glass-float", "text-ink", "size-12"]),
    );
  });

  it("appends an extra className last", () => {
    expect(buttonClassName({ className: "w-full" }).endsWith(" w-full")).toBe(
      true,
    );
  });
});
