"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { closeDialogsIn } from "@/components/closeDialogsIn";
import { Tabs, type TabItem } from "@/components/Tabs";
import { AddExpenseButton } from "@/features/expense/AddExpenseForm";
import { cx } from "@/lib/cx";

type Screens = {
  tab: string;
  setTab: (tab: string) => void;
  /** The open tab shows the group's name and cards over it on phones too. */
  home: boolean;
};

// Without a provider everything shows, as from md up.
export const ScreensContext = createContext<Screens>({
  tab: "expenses",
  setTab: () => {},
  home: true,
});

export const useGroupScreen = () => useContext(ScreensContext);

/**
 * Which tab of the group page is open. Below md each tab is a screen of its
 * own: the group's name and cards show on Expenses (while getting started on
 * Members too, which is open first then), and the other screens start with
 * their own heading. From md up the tab only changes the panel. All of it is
 * CSS on the same markup, so forms and dialogs keep their state.
 */
export function GroupScreens({
  gettingStarted,
  children,
}: {
  gettingStarted: boolean;
  children: ReactNode;
}) {
  const first = gettingStarted ? "members" : "expenses";
  const [tab, setTab] = useState(first);
  // The first expense opens Expenses (state adjusted during render).
  const [seen, setSeen] = useState(gettingStarted);
  if (gettingStarted !== seen) {
    setSeen(gettingStarted);
    setTab(first);
  }
  const home = tab === "expenses" || (gettingStarted && tab === "members");
  return (
    <ScreensContext value={{ tab, setTab, home }}>{children}</ScreensContext>
  );
}

/** The cards over the tabs: on phones only on the home screens. */
export function HomeCards({ children }: { children: ReactNode }) {
  const { home, setTab } = useGroupScreen();
  const ref = useRef<HTMLDivElement>(null);

  // A dialog in a hidden card is drawn nowhere and blocks the page, so its
  // screen opens (as Tabs does for its panels): a form that failed after its
  // dialog was closed opens again, or a phone held sideways, wide enough to
  // show the cards on every tab, is turned back with a dialog open.
  useEffect(() => {
    const cards = ref.current!;
    const show = () => {
      if (
        cards.getClientRects().length === 0 &&
        cards.querySelector("dialog[open]")
      )
        setTab("expenses");
    };
    const observer = new MutationObserver(show);
    observer.observe(cards, {
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    const wide = window.matchMedia("(min-width: 48rem)");
    wide.addEventListener("change", show);
    return () => {
      observer.disconnect();
      wide.removeEventListener("change", show);
    };
  }, [setTab]);

  // The other way round: another tab opened over a card's dialog.
  useLayoutEffect(() => {
    const cards = ref.current!;
    if (!home && cards.getClientRects().length === 0) closeDialogsIn(cards);
  }, [home]);

  return (
    <div
      ref={ref}
      className={cx("flex flex-col gap-4", !home && "max-md:hidden")}
    >
      {children}
    </div>
  );
}

/** A panel's own heading, phones only: from md up the tab names the panel. */
export function ScreenHeading({
  title,
  note,
  action,
}: {
  title: string;
  /** How many ("3 members"), as the phone's tabs show no count. */
  note?: string;
  action?: ReactNode;
}) {
  const { home } = useGroupScreen();
  return (
    <div className="mb-4 flex min-h-11 items-center justify-between gap-4 md:hidden">
      <div className="flex min-w-0 flex-col">
        <h2
          className={home ? "text-xl font-semibold" : "text-3xl/10 font-bold"}
        >
          {title}
        </h2>
        {note && <p className="text-sm text-muted">{note}</p>}
      </div>
      {action}
    </div>
  );
}

export function GroupTabs({
  tabs,
  canAdd,
}: {
  tabs: readonly TabItem[];
  /** Add expense stands beside the phone's tabs. */
  canAdd: boolean;
}) {
  const { tab, setTab } = useGroupScreen();
  return (
    <Tabs
      label="Group details"
      tabs={tabs}
      open={tab}
      onOpenChange={setTab}
      action={canAdd && <AddExpenseButton round />}
    />
  );
}
