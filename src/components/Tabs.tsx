"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cx } from "@/lib/cx";
import { closeDialogsIn } from "./closeDialogsIn";

export type TabItem = {
  /** Stable key, also what `open` names. */
  id: string;
  label: string;
  /** Shown after the label (e.g. "Expenses 3"); left out when undefined. */
  count?: number;
  /** In the phone's bar: alone while closed, before the label while open. */
  icon: ReactNode;
  panel: ReactNode;
};

export type TabsProps = {
  /** Names the tab list for screen readers. */
  label: string;
  tabs: readonly TabItem[];
  /** The open tab; the first tab when unknown. */
  open: string;
  onOpenChange: (id: string) => void;
  /** Stands beside the phone's bar (a round button); not drawn from md up. */
  action?: ReactNode;
};

/**
 * WAI-ARIA tabs (automatic activation), then one panel per tab: an underline
 * tab row from md up; below md a glass bar of icons that floats at the bottom
 * of the screen, the open tab with its label, and `action` beside it.
 * ←/→ move to and open the previous/next tab (wrapping), Home/End the
 * first/last; only the open tab is in the Tab order (roving tabindex).
 *
 * Every panel stays rendered and the closed ones are `hidden`, so a Modal form
 * inside a panel keeps its state across a tab switch, and the open tab stays
 * open across a Server Action's refresh() (client state is kept by the parent).
 *
 * A Modal that opens inside a closed panel (a form that reopens on an error
 * that came back after the user switched tabs) would be drawn nowhere while
 * showModal() makes the rest of the page inert, so its tab is opened then.
 */
export function Tabs({ label, tabs, open, onOpenChange, action }: TabsProps) {
  const id = useId();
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
        // Only a hidden one: a call for the tab that is open already can be
        // applied late, over a change that came after it (the first expense's).
        if (panels.current[index]?.hidden) onOpenChange(ids[index]);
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
  }, [tabIds, onOpenChange]);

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

  const openId = tabs.some((tab) => tab.id === open) ? open : tabs[0]?.id;

  // The open tab can change under an open dialog: a save that lands, or a late
  // error in another tab.
  useLayoutEffect(() => {
    for (const panel of panels.current) {
      if (panel?.hidden) closeDialogsIn(panel);
    }
  }, [openId]);

  const tabId = (index: number) => `${id}-tab-${index}`;
  const panelId = (index: number) => `${id}-panel-${index}`;

  function pick(id: string) {
    onOpenChange(id);
    // On phones a tab is a screen, so it starts at the top.
    if (!window.matchMedia("(min-width: 48rem)").matches) window.scrollTo(0, 0);
  }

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
    pick(tabs[next].id);
    buttons.current[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      {/* From md: words on the page, one thin line under the row, as wide as
          its tabs. Below md: the floating bar; the page fades out under it. */}
      <div
        data-bottom-bar=""
        className="max-md:pointer-events-none max-md:fixed max-md:justify-center max-md:inset-x-0 max-md:bottom-0 max-md:z-10 max-md:flex max-md:gap-2.5 max-[22.4375rem]:gap-1.5 max-md:pr-[max(0.75rem,var(--edge-right))] max-md:pb-(--bottom-gap) max-md:pl-[max(0.75rem,var(--edge-left))] max-md:*:pointer-events-auto md:border-b md:border-border"
      >
        <div
          aria-hidden="true"
          data-edge="bottom"
          className="edge-fade pointer-events-none! md:hidden"
        />
        <div
          role="tablist"
          aria-label={label}
          className="relative flex max-md:h-13 max-md:min-w-0 max-md:rounded-full max-md:p-0.75 max-[22.4375rem]:p-0.5 max-md:glass-float md:w-max md:gap-5"
        >
          {tabs.map((tab, index) => {
            const isOpen = tab.id === openId;
            return (
              <button
                key={tab.id}
                ref={(element) => {
                  buttons.current[index] = element;
                }}
                type="button"
                role="tab"
                id={tabId(index)}
                aria-selected={isOpen}
                aria-controls={panelId(index)}
                tabIndex={isOpen ? 0 : -1}
                onClick={() => pick(tab.id)}
                onKeyDown={(event) => onKeyDown(event, index)}
                className={cx(
                  "group flex items-center whitespace-nowrap forced-colors:aria-selected:underline",
                  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus",
                  // Ink also while closed: muted is too weak on glass. The
                  // open one is as wide whatever its label, so the bar and the
                  // action beside it never move; the others share the rest.
                  "max-md:min-w-0 max-md:shrink max-md:w-13 max-md:justify-center max-md:gap-1.5 max-md:rounded-full max-md:text-sm max-md:text-ink max-[22.4375rem]:gap-1 max-[22.4375rem]:text-xs",
                  "max-md:aria-selected:shrink-0 max-md:aria-selected:w-32 max-md:aria-selected:bg-ink/12 max-md:aria-selected:font-semibold max-[22.4375rem]:aria-selected:w-25",
                  "md:h-11 md:shrink-0 md:gap-1.5 md:text-[15px] md:text-muted md:not-aria-selected:hover:text-ink",
                  // Open: ink, semibold and a 2px primary bar on the row's line.
                  "md:aria-selected:font-semibold md:aria-selected:text-ink md:aria-selected:shadow-[inset_0_-2px_0_var(--color-primary)]",
                )}
              >
                <span className="md:hidden [&>svg]:size-5.5 max-[22.4375rem]:[&>svg]:size-5">
                  {tab.icon}
                </span>
                {/* An invisible semibold copy holds the open width, so the
                    row never shifts when another tab opens. On phones a closed
                    tab's label is for screen readers only. */}
                <span
                  data-label={tab.label}
                  className="inline-flex flex-col max-md:group-not-aria-selected:sr-only after:invisible after:h-0 after:overflow-hidden after:font-semibold after:content-[attr(data-label)]"
                >
                  {tab.label}
                </span>
                {tab.count !== undefined && (
                  // A quiet round badge: the open tab's number ink and bold.
                  // The phone's bar has no room for it; a screen reader has.
                  <span className="max-md:sr-only md:inline-flex md:h-5 md:min-w-5 md:items-center md:justify-center md:rounded-full md:bg-field md:px-1.5 md:text-xs md:font-medium md:text-muted md:tabular-nums md:group-aria-selected:font-semibold md:group-aria-selected:text-ink">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {action && <div className="relative flex md:hidden">{action}</div>}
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
