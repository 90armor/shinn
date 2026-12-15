import type { SVGProps } from "react";

// The favicon (src/app/icon.svg) uses this same "s"; icon.test.ts checks it.
export const LOGO_S_PATH =
  "M26 49C24 45.5 20 44.5 14 44.5C7 44.5 3.5 48 3.5 52C3.5 57 8 58.5 14 60C20 61.5 24.5 63 24.5 68C24.5 72.5 20.5 75.5 14 75.5C7.5 75.5 4 74 2 70.5";

export type LogoProps = Omit<
  SVGProps<SVGSVGElement>,
  "viewBox" | "children" | "width" | "height"
> & {
  /** Height in px (default 32); the width follows the logo's shape. */
  height?: number;
};

// viewBox width / height.
const ASPECT = 196 / 68;

/**
 * The Shinn wordmark: lowercase "shinn" drawn as strokes, with a coin for the
 * dot of the i. Its accessible name is "Shinn"; the letters inherit the text
 * color. Size it with `height`, not a class: an inline <svg> with no width
 * attribute fills its container, and `cx` does not merge Tailwind classes.
 */
export function Logo({ height = 32, ...props }: LogoProps) {
  return (
    <svg
      viewBox="-3 12 196 68"
      role="img"
      aria-label="Shinn"
      fill="none"
      stroke="currentColor"
      strokeWidth={9}
      width={Math.round(height * ASPECT)}
      height={height}
      {...props}
    >
      <path d={LOGO_S_PATH} strokeLinecap="round" />
      <path d="M44 12V80M44 58A13 13 0 0 1 70 58V80" />
      <path d="M91 40V80" />
      <path d="M112 40V80M112 58A13 13 0 0 1 138 58V80" />
      <path d="M159 40V80M159 58A13 13 0 0 1 185 58V80" />
      <circle cx={91} cy={25} r={7} stroke="none" className="fill-owe" />
    </svg>
  );
}
