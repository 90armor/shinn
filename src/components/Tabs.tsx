"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cx } from "@/lib/cx";

export type TabItem = {
  /** Stable key, also what `defaultTab` names. */
  id: string;
  label: string;
  /** Shown after the label (e.g. "Expenses 3"); left out when undefined. */
  count?: number;
  panel: ReactNode;
};

export type TabsProps = {
  /** Names the tab list for screen readers. */
  label: string;
  tabs: readonly TabItem[];
  /** The tab open on the first render; the first tab when missing or unknown. */
  defaultTab?: string;
};

/**
 * WAI-ARIA tabs (automatic activation): an underline tab row, then one panel
 * per tab. ←/→ move to and open the previous/next tab (wrapping), Home/End the
 * first/last; only the open tab is in the Tab order (roving tabindex).
 *
 * Every panel stays rendered and the closed ones are `hidden`, so a Modal form
 * inside a panel keeps its state across a tab switch, and the open tab stays
 * open across a Server Action's refresh() (client state is kept).
 *
 * A Modal that opens inside a closed panel (a form that reopens on an error
 * that came back after the user switched tabs) would be drawn nowhere while
 * showModal() makes the rest of the page inert, so its tab is opened then.
 */
export function Tabs({ label, tabs, defaultTab }: TabsProps) {
  const id = useId();
  const [picked, setPicked] = useState(defaultTab);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const panels = useRef<(HTMLDivElement | null)[]>([]);
  const tabIds = tabs.map((tab) => tab.id).join("\n");

  useEffect(() => {
    const ids = tabIds.split("\n");
    const observer = new MutationObserver((records) => {
      for (const { target } of records) {
        if (!(target instanceof HTMLDialogElement) || !target.open) continue;
        const index = panels.current.findIndex((panel) =>
          panel?.contains(target),
        );
        if (index !== -1) setPicked(ids[index]);
      }
    });
    for (const panel of panels.current) {
      if (panel) {
        observer.observe(panel, {
          subtree: true,
          attributes: true,
          attributeFilter: ["open"],
        });
      }
    }
    return () => observer.disconnect();
  }, [tabIds]);

  // Safari does not focus a tapped button but the panel around it, and gives
  // the panel the focus back when the button's dialog closes, with a ring
  // (:focus-visible). So the ring shows only when the Tab key moved the focus.
  const byTabKey = useRef(false);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      // Alt or Cmd may be on its way to another window: on return the browser
      // focuses the panel again, and its ring must still be there.
      if (["Alt", "Control", "Meta", "Shift"].includes(event.key)) return;
      byTabKey.current = event.key === "Tab";
    };
    const onPointer = () => {
      byTabKey.current = false;
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointer, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);

  const openId = tabs.some((tab) => tab.id === picked) ? picked : tabs[0]?.id;

  const tabId = (index: number) => `${id}-tab-${index}`;
  const panelId = (index: number) => `${id}-panel-${index}`;

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = tabs.length - 1;
    const next =
      event.key === "ArrowRight"
        ? index === last
          ? 0
          : index + 1
        : event.key === "ArrowLeft"
          ? index === 0
            ? last
            : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    setPicked(tabs[next].id);
    buttons.current[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Underline tabs: words on the page, one thin line under the row.
          Below sm the tabs spread across the width (14px text); when they
          don't fit (under about 360px) the row slides sideways, reaching the
          screen edges (the page's px-4), so a tab cut at the edge shows
          there is more. From sm up the row is as wide as its tabs. */}
      <div className="-mx-4 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <div
          role="tablist"
          aria-label={label}
          className="flex w-full min-w-max justify-between gap-1 sm:w-max sm:justify-start sm:gap-5"
        >
          {tabs.map((tab, index) => {
            const open = tab.id === openId;
            return (
              <button
                key={tab.id}
                ref={(element) => {
                  buttons.current[index] = element;
                }}
                type="button"
                role="tab"
                id={tabId(index)}
                aria-selected={open}
                aria-controls={panelId(index)}
                tabIndex={open ? 0 : -1}
                onClick={() => setPicked(tab.id)}
                onKeyDown={(event) => onKeyDown(event, index)}
                className={cx(
                  "group inline-flex h-11 shrink-0 items-center gap-1 text-sm whitespace-nowrap text-muted sm:gap-1.5 sm:text-[15px]",
                  // Inside the scrolling row, so the ring sits inside the tab.
                  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus",
                  "not-aria-selected:hover:text-ink",
                  // Open: ink, semibold and a 2px primary bar on the row's line.
                  "aria-selected:font-semibold aria-selected:text-ink aria-selected:shadow-[inset_0_-2px_0_var(--color-primary)]",
                  // Forced colors drop shadows; an underline stays.
                  "forced-colors:aria-selected:underline",
                )}
              >
                {/* An invisible semibold copy holds the open width, so the
                    row never shifts when another tab opens. */}
                <span
                  data-label={tab.label}
                  className="inline-flex flex-col after:invisible after:h-0 after:overflow-hidden after:font-semibold after:content-[attr(data-label)]"
                >
                  {tab.label}
                </span>
                {tab.count !== undefined && (
                  // A quiet round badge: the open tab's number ink and bold.
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-field px-1 text-xs sm:px-1.5 font-medium tabular-nums text-muted group-aria-selected:font-semibold group-aria-selected:text-ink">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.id}
          ref={(element) => {
            panels.current[index] = element;
          }}
          role="tabpanel"
          id={panelId(index)}
          aria-labelledby={tabId(index)}
          hidden={tab.id !== openId}
          // A panel may start with plain text, so it takes focus itself
          // (WAI-ARIA tabs pattern).
          tabIndex={0}
          onFocus={(event) => {
            if (event.target !== event.currentTarget) return;
            event.currentTarget.toggleAttribute(
              "data-tab-key",
              byTabKey.current,
            );
          }}
          className="not-data-tab-key:outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
        >
          {tab.panel}
        </div>
      ))}
    </div>
  );
}
