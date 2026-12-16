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
 * WAI-ARIA tabs (automatic activation): a segmented tab row, then one panel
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
      {/* Below sm one row of equal columns across the full width, so every
          tab shows on a phone (mockup D); from sm a row as wide as its tabs,
          scrolling sideways if they ever don't fit. */}
      <div
        role="tablist"
        aria-label={label}
        className="grid grid-flow-col auto-cols-fr gap-1 rounded-lg bg-field p-1 sm:flex sm:max-w-full sm:self-start sm:overflow-x-auto forced-colors:border"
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
                // Below sm: smaller text, and a count too long for the
                // column wraps under the label instead of spilling over.
                "inline-flex min-h-11 min-w-0 flex-wrap items-center justify-center gap-x-1 rounded-md px-1 py-1 text-[13px] leading-tight font-medium text-muted",
                "sm:shrink-0 sm:flex-nowrap sm:gap-x-1.5 sm:px-3.5 sm:py-0 sm:text-sm sm:whitespace-nowrap",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                "not-aria-selected:hover:text-ink",
                // Open: fill, outline and ink, as SegmentedControl's selected
                // segment (the fill alone is too faint on the light field).
                "aria-selected:bg-segment aria-selected:text-ink aria-selected:shadow-card aria-selected:inset-ring aria-selected:inset-ring-border-strong",
                // Forced colors drop fills and box-shadow rings; an outline stays.
                "forced-colors:aria-selected:outline-2",
              )}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span className="tabular-nums">{tab.count}</span>
              )}
            </button>
          );
        })}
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
          className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
        >
          {tab.panel}
        </div>
      ))}
    </div>
  );
}
