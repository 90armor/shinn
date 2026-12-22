import { describe, expect, it } from "vitest";
import { formatAmountTyping } from "./amountTyping";

/** "1,2|34" -> the text and its caret; "1,[23]4" -> the text and its selection. */
function parse(marked: string) {
  const value = marked.replace(/[|[\]]/g, "");
  const start = marked.search(/[|[]/);
  const close = marked.indexOf("]");
  return { value, start, end: close === -1 ? start : close - 1 };
}

const show = ({ value, caret }: { value: string; caret: number }) =>
  `${value.slice(0, caret)}|${value.slice(caret)}`;

/** Types or pastes `text` over the selection, as the browser does first. */
function insert(from: string, text: string): string {
  const before = parse(from);
  return show(
    formatAmountTyping(
      before,
      {
        value:
          before.value.slice(0, before.start) +
          text +
          before.value.slice(before.end),
        caret: before.start + text.length,
      },
      null,
    ),
  );
}

/** Backspace or Delete. */
function remove(from: string, deleted: "backward" | "forward"): string {
  const before = parse(from);
  let { start, end } = before;
  if (start === end) {
    if (deleted === "backward") start -= 1;
    else end += 1;
  }
  return show(
    formatAmountTyping(
      before,
      {
        value: before.value.slice(0, start) + before.value.slice(end),
        caret: start,
      },
      deleted,
    ),
  );
}

/** One key at a time into an empty field. */
const typeKeys = (keys: string) =>
  [...keys].reduce((field, key) => insert(field, key), "|");

describe("formatAmountTyping: typing", () => {
  it.each([
    ["999", "999|"],
    ["45000", "45,000|"],
    ["1234567", "1,234,567|"],
    ["1234.56", "1,234.56|"],
    ["0.05", "0.05|"],
    [".5", ".5|"],
    ["1234.5678", "1,234.5678|"],
    // Commas typed by hand end up the same.
    ["1,234,567", "1,234,567|"],
  ])("keys %j -> %j", (keys, expected) => {
    expect(typeKeys(keys)).toBe(expected);
  });

  it.each([
    // The caret stays right after the typed digit, commas moved or not.
    ["123|,456", "9", "1,239|,456"],
    ["|234", "1", "1|,234"],
    ["1,|234", "9", "19|,234"],
    ["1,[23]4", "5", "15|4"],
    ["[1,234]", "5", "5|"],
    ["1,234|.50", "5", "12,345|.50"],
    ["1,234.|5", "0", "1,234.0|5"],
  ])("%j, key %j -> %j", (from, key, expected) => {
    expect(insert(from, key)).toBe(expected);
  });
});

describe("formatAmountTyping: Backspace and Delete", () => {
  it.each([
    ["1,234|", "backward", "123|"],
    ["1,234,567|", "backward", "123,456|"],
    ["1|,234", "backward", "|234"],
    ["10|,000", "backward", "1|,000"],
    // Only a comma went: the digit next to it goes too, or the comma would
    // come straight back.
    ["1,|234", "backward", "|234"],
    ["12,|345", "backward", "1|,345"],
    ["1|,234", "forward", "1|34"],
    ["1,234|,567", "forward", "123,4|67"],
    // Delete at the very start.
    ["|1,234", "forward", "|234"],
    ["|1,234,567", "forward", "|234,567"],
    // The comma itself was selected: only the comma goes, and comes back.
    ["1[,]234", "backward", "1|,234"],
    ["[1,234]", "backward", "|"],
  ] as const)("%j %s -> %j", (from, deleted, expected) => {
    expect(remove(from, deleted)).toBe(expected);
  });

  it("the first digit of 100,000 deleted, then 25 put there", () => {
    expect(remove("|100,000", "forward")).toBe("|00,000");
    expect(insert("|00,000", "25")).toBe("2,5|00,000");
  });
});

describe("formatAmountTyping: paste", () => {
  it.each([
    ["|", "45000", "45,000|"],
    ["|", "45,000", "45,000|"],
    ["|", "1,234.50", "1,234.50|"],
    ["1,|000", "000", "1,000|,000"],
    ["1,000|", "000", "1,000,000|"],
    ["1,000|", "1,500", "10,001,500|"],
  ])("%j, paste %j -> %j", (from, text, expected) => {
    expect(insert(from, text)).toBe(expected);
  });
});

// A comma the user put in an odd place may be a decimal comma: dropping it
// would turn 12,50 into 1,250. It stays, and the server rejects it.
describe("formatAmountTyping: an oddly placed comma is never dropped", () => {
  it("typed key by key", () => {
    expect(typeKeys("12,")).toBe("12,|");
    expect(typeKeys("12,50")).toBe("12,50|");
  });

  it.each([
    ["|", "1,50", "1,50|"],
    ["[1,000]", "1,50", "1,50|"],
    ["|", ",5", ",5|"],
    ["|", "1.5,0", "1.5,0|"],
  ])("%j, paste %j -> %j", (from, text, expected) => {
    expect(insert(from, text)).toBe(expected);
  });

  it.each([
    ["12,50|", "backward", "12,5|"],
    ["12,|", "backward", "12|"],
    ["12|,", "forward", "12|"],
    // The comma alone goes: all four digits stay.
    ["12,|50", "backward", "1,2|50"],
    ["12|,50", "forward", "1,2|50"],
  ] as const)("%j %s -> %j", (from, deleted, expected) => {
    expect(remove(from, deleted)).toBe(expected);
  });

  it("a decimal comma corrected to a dot keeps the amount", () => {
    expect(insert(remove("12,|50", "backward"), ".")).toBe("12.|50");
  });
});

describe("formatAmountTyping: Burmese digits", () => {
  it.each([
    ["|", "၄၅၀၀၀", "45,000|"],
    ["|", "၄၅,၀၀၀", "45,000|"],
    ["1,23|", "၄", "1,234|"],
    ["|", "၁၂.၅၀", "12.50|"],
    // Digits read even where the commas are left alone.
    ["|", "၁၂,၅၀", "12,50|"],
  ])("%j, %j -> %j", (from, text, expected) => {
    expect(insert(from, text)).toBe(expected);
  });

  it("one key at a time", () => {
    expect(typeKeys("၁၂၃၄၅")).toBe("12,345|");
  });
});

describe("formatAmountTyping: other text is left exactly as typed", () => {
  it.each(["45,000 MMK", "-5", "-၅", "၄၅ ကျပ်", "abc", "1.2.3", "ဝ", " 1500"])(
    "%j",
    (text) => {
      expect(insert("|", text)).toBe(`${text}|`);
    },
  );
});
