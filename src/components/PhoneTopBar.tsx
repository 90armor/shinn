"use client";

import {
  useRef,
  useSyncExternalStore,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from "react";
import { cx } from "@/lib/cx";

type PhoneTopBarProps = HTMLAttributes<HTMLDivElement> & {
  /** At the left (Back). Without it `end` still stays at the right. */
  start?: ReactNode;
  /** At the right (Menu, ⋯). */
  end: ReactNode;
  /** Shown in the middle; with `heading`, once that is out of sight. */
  title?: string;
  heading?: RefObject<HTMLElement | null>;
};

function subscribe(onChange: () => void): () => void {
  window.addEventListener("scroll", onChange, { passive: true });
  window.addEventListener("resize", onChange);
  return () => {
    window.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
  };
}

/**
 * Below md: glass buttons that float at the top while the page scrolls under
 * them and fades out (`.edge-fade` in globals.css). It takes no room in the
 * page, and a tap between the buttons goes through to what is under it.
 */
export function PhoneTopBar({
  start,
  end,
  title,
  heading,
  className,
  ...props
}: PhoneTopBarProps) {
  const bar = useRef<HTMLDivElement>(null);
  const scrolled = useSyncExternalStore(
    subscribe,
    () => window.scrollY > 0,
    () => false,
  );
  const titleGone = useSyncExternalStore(
    subscribe,
    () =>
      !!heading?.current &&
      !!bar.current &&
      heading.current.getBoundingClientRect().bottom <
        bar.current.getBoundingClientRect().bottom,
    () => false,
  );

  return (
    <div
      ref={bar}
      {...props}
      className={cx(
        "pointer-events-none fixed inset-x-0 top-0 z-10 pt-(--edge-top) pr-[calc(1rem+var(--edge-right))] pl-[calc(1rem+var(--edge-left))] md:hidden",
        className,
      )}
    >
      {/* Not at rest: it would lie over the logo. */}
      <div
        aria-hidden="true"
        className={cx(
          "edge-fade motion-safe:transition-opacity",
          !scrolled && "opacity-0",
        )}
      />
      <div className="relative flex h-14 items-center gap-3 *:pointer-events-auto">
        {start}
        <div className="pointer-events-none! flex min-w-0 flex-1 justify-center">
          {title && (!heading || titleGone) && (
            // The page's h1 says it to a screen reader. It takes its own taps:
            // what it covers must not be pressed through it.
            <span
              aria-hidden="true"
              data-bar-title=""
              className="glass-float pointer-events-auto truncate rounded-full px-5 py-2.5 leading-7 font-semibold motion-safe:transition-opacity starting:opacity-0"
            >
              {title}
            </span>
          )}
        </div>
        {end}
      </div>
    </div>
  );
}
