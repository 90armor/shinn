"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AmountText } from "@/components/AmountText";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import {
  ArrowRightIcon,
  ReceiptIcon,
  SettleIcon,
  UsersIcon,
} from "@/components/Icons";
import { Initials } from "@/components/Initials";
import { settleHeading } from "@/features/balance/balanceView";
import { cx } from "@/lib/cx";
import { EXAMPLE_GROUP } from "./exampleGroup";
import { maySwap, SEEN_RATIO, swapOnce, type SwapOnce } from "./swapOnce";

/**
 * Home's first visit: an example group and the three steps in one place, side
 * by side in a row that slides (swipe, or the two dots). Seen for 6 s and
 * untouched, it slides to the steps by itself, once per page load.
 *
 * Both cards stay readable to a screen reader all the time, so nothing
 * changes under it when they swap.
 */
export function HomeSwap() {
  const block = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const once = useRef<SwapOnce>(null);
  const [showsSteps, setShowsSteps] = useState(false);

  function show(steps: boolean) {
    const row = track.current;
    // The browser stops at the row's end. It slides or jumps by the row's
    // own scroll-behavior (motion-safe).
    row?.scrollTo({ left: steps ? row.scrollWidth : 0 });
  }

  useEffect(() => {
    const element = block.current;
    if (!element) return;
    // Kept across re-runs: a page left and shown again (cacheComponents'
    // <Activity>) runs this again, and must not swap a second time. So the
    // cleanup only pauses it.
    const swap = (once.current ??= swapOnce(() => show(true)));
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let ratio = 0;
    const update = () =>
      swap.watch(
        maySwap({
          ratio,
          tabVisible: document.visibilityState === "visible",
          reducedMotion: motion.matches,
        }),
      );
    const observer = new IntersectionObserver(
      (entries) => {
        ratio = entries[entries.length - 1].intersectionRatio;
        update();
      },
      { threshold: SEEN_RATIO },
    );
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    motion.addEventListener("change", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      motion.removeEventListener("change", update);
      swap.watch(false);
    };
  }, []);

  const next = showsSteps ? "Show the example" : "Show how it works";
  const stop = () => once.current?.stop();

  return (
    <div
      ref={block}
      onPointerDown={stop}
      onWheel={stop}
      onFocus={stop}
      className="flex min-w-0 flex-col items-center gap-1"
    >
      {/* p-1 -m-1: room for the cards' shadow, which a scrolling row clips. */}
      <div
        ref={track}
        // Chrome makes a scrolling row a tab stop; the dots are enough.
        tabIndex={-1}
        onScroll={(event) => {
          // Also a scroll nobody pressed for (a screen reader moving to the
          // other card). The swap's own scroll comes after it is done.
          stop();
          const row = event.currentTarget;
          setShowsSteps(
            row.scrollLeft > (row.scrollWidth - row.clientWidth) / 2,
          );
        }}
        className="-m-1 flex snap-x snap-mandatory gap-3 self-stretch overflow-x-auto p-1 [scrollbar-width:none] motion-safe:scroll-smooth"
      >
        <SwapCard>
          <ExampleCard />
        </SwapCard>
        <SwapCard>
          <StepsCard />
        </SwapCard>
      </div>
      <Button
        variant="quiet"
        size="icon"
        aria-label={next}
        title={next}
        onClick={() => show(!showsSteps)}
      >
        <span aria-hidden="true" className="flex gap-1.5">
          <Dot on={!showsSteps} />
          <Dot on={showsSteps} />
        </span>
      </Button>
    </div>
  );
}

function SwapCard({ children }: { children: ReactNode }) {
  return (
    <Card className="flex w-full shrink-0 snap-center flex-col gap-3">
      {children}
    </Card>
  );
}

function Dot({ on }: { on: boolean }) {
  return (
    <span
      className={cx(
        "h-1.5 rounded-full motion-safe:transition-[width] forced-colors:border",
        on ? "w-4.5 bg-muted" : "w-1.5 bg-border-strong",
      )}
    />
  );
}

/** A picture of a group: nothing in it can be pressed. */
function ExampleCard() {
  const { name, members, expenses, transfers } = EXAMPLE_GROUP;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{name}</h2>
        <span className="rounded-full bg-field px-2.5 py-0.5 text-xs font-medium text-muted">
          Example
        </span>
      </div>
      <ul className="flex flex-col">
        {expenses.map(({ title, paidBy, amount }) => (
          <li
            key={title}
            className="flex items-center gap-3 border-border py-2 not-first:border-t"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span>{title}</span>
              <span className="text-sm text-muted">
                {/* Breaks only after the "·", like an Expenses row. */}
                <span className="inline-block">{`Paid by ${paidBy} ·`}</span>{" "}
                <span className="inline-block">{`split ${members.length} ways`}</span>
              </span>
            </span>
            <AmountText money={amount} className="font-semibold" />
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1 border-t border-border pt-3">
        <h3 className="font-semibold">{settleHeading(transfers.length)}</h3>
        <ul className="flex flex-col">
          {transfers.map(({ from, to, amount }) => (
            <li
              key={`${from}-${to}`}
              className="flex items-center gap-2 border-border py-2 not-first:border-t sm:gap-3"
            >
              {/* Decoration, dropped under 360px, as in Who pays whom. */}
              <span
                aria-hidden="true"
                className="flex shrink-0 items-center max-[359px]:hidden"
              >
                <Initials name={from} tone="owe" />
                <span className="text-muted">
                  <ArrowRightIcon />
                </span>
                <Initials name={to} tone="owed" />
              </span>
              <span className="min-w-0 flex-1 text-sm sm:text-base">
                {from} <span className="text-muted">pays</span> {to}
              </span>{" "}
              <AmountText money={amount} className="font-semibold" />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

const STEPS: readonly { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <UsersIcon />,
    title: "Create a group",
    text: "Name it and add the people in it.",
  },
  {
    icon: <ReceiptIcon />,
    title: "Add expenses",
    text: "Who paid, who shared, split equally, by amount or by shares.",
  },
  {
    icon: <SettleIcon />,
    title: "Settle up",
    text: "Shinn works out a short list of payments. Mark them paid.",
  },
];

function StepsCard() {
  return (
    <>
      <h2 className="font-semibold">How it works</h2>
      {/* The example is the taller card: the steps spread over its height. */}
      <ol className="flex flex-1 flex-col justify-evenly gap-4">
        {STEPS.map((step) => (
          <li key={step.title} className="flex gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-md bg-field text-primary">
              {step.icon}
            </span>
            <span className="flex flex-col">
              <span className="font-semibold">{step.title}</span>
              <span className="text-sm text-muted">{step.text}</span>
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
