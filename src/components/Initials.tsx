import { cx } from "@/lib/cx";
import { initials } from "@/lib/initials";

const toneClasses = {
  owe: "bg-owe-subtle text-owe",
  owed: "bg-owed-subtle text-owed",
  neutral: "bg-field text-ink",
} as const;

export type InitialsProps = {
  name: string;
  /** owe: who pays; owed: who is paid; neutral: just a person. */
  tone: keyof typeof toneClasses;
};

/**
 * A person's initials in a small circle. Decoration: put it inside an
 * aria-hidden wrapper, next to the visible name.
 */
export function Initials({ name, tone }: InitialsProps) {
  return (
    <span
      className={cx(
        "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        toneClasses[tone],
      )}
    >
      {initials(name)}
    </span>
  );
}
