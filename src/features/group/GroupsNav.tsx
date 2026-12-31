"use client";

import { usePathname } from "next/navigation";
import {
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Button, buttonClassName } from "@/components/Button";
import { DialogLink } from "@/components/DialogLink";
import { Drawer } from "@/components/Drawer";
import { MenuIcon, PlusIcon } from "@/components/Icons";
import { Logo } from "@/components/Logo";
import { PhoneTopBar } from "@/components/PhoneTopBar";
import { AboutLink } from "@/features/about/AboutLink";
import { AccountButton } from "@/features/account/AccountButton";
import type { AccountStatus } from "@/features/account/accountStatus";
import { SignIn } from "@/features/account/SignIn";
import { useAccount } from "@/features/account/useAccount";
import { ThemeChoice } from "@/features/theme/ThemeChoice";
import { cx } from "@/lib/cx";
import { GroupsFoldButton } from "./GroupsFoldButton";
import {
  byLastUpdated,
  deviceStorage,
  groupIdFromPath,
  parseRecentGroups,
  readRecentGroupsRaw,
  shownGroups,
  subscribeRecentGroups,
  type RecentGroup,
} from "./recentGroups";
import { UpdatedDay } from "./UpdatedDay";

/** The list changed in another tab or this one; module-level, so the reference is stable. */
const subscribe = (onChange: () => void) =>
  subscribeRecentGroups(window, onChange);

// Tailwind's md breakpoint: the sidebar shows from here, the phone bar below.
const DESKTOP_QUERY = "(min-width: 768px)";

const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * Groups nav in the root layout: a sticky sidebar from md up; below md a top
 * bar whose Menu opens the same nav in a Drawer. The group list is this
 * device's recent groups (localStorage), so the server snapshot is `undefined`
 * (as in HomeGroups): the server and hydration renders do not know the list
 * yet, unlike the browser's `null` for "nothing stored".
 * Uses usePathname, so the layout wraps it in <Suspense> (cacheComponents).
 */
export function GroupsNav() {
  const raw = useSyncExternalStore(
    subscribe,
    () => readRecentGroupsRaw(deviceStorage),
    () => undefined,
  );
  const groups = useMemo(
    () => (raw === undefined ? null : byLastUpdated(parseRecentGroups(raw))),
    [raw],
  );
  const account = useAccount();
  const pathname = usePathname();
  const currentId = groupIdFromPath(pathname);
  const drawerId = useId();
  const [menuOpen, setMenuOpen] = useState(false);

  // A new page (a link, or Back) closes the menu: state adjusted during
  // render (react.dev › You Might Not Need an Effect), not in an effect.
  const [shownPath, setShownPath] = useState(pathname);
  if (pathname !== shownPath) {
    setShownPath(pathname);
    setMenuOpen(false);
  }

  // At md the phone bar (and so the open Drawer) is no longer drawn, while
  // showModal() would keep the rest of the page inert: close it.
  useEffect(() => {
    const desktop = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => {
      if (desktop.matches) setMenuOpen(false);
    };
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  const close = () => setMenuOpen(false);

  return (
    <>
      <Sidebar>
        <NavContent
          account={account}
          groups={groups}
          currentId={currentId}
          newGroupOnPage={pathname === "/"}
        />
      </Sidebar>
      {currentId && <style>{hidePhoneBarCss(currentId)}</style>}
      <PhoneBar
        menu={
          <>
            <Button
              variant="glass"
              size="icon-lg"
              aria-label="Menu"
              title="Menu"
              aria-expanded={menuOpen}
              aria-controls={drawerId}
              onClick={() => setMenuOpen(true)}
            >
              <MenuIcon />
            </Button>
            <Drawer id={drawerId} open={menuOpen} onClose={close} label="Menu">
              <NavContent
                account={account}
                groups={groups}
                currentId={currentId}
                onNavigate={close}
              />
            </Drawer>
          </>
        }
      />
    </>
  );
}

/**
 * The Suspense fallback: the same frame with no list and no current mark, so
 * the prerendered shell already has the sidebar and nothing shifts sideways.
 */
export function GroupsNavShell() {
  return (
    <>
      <Sidebar>
        <NavContent groups={null} currentId={null} />
      </Sidebar>
      <PhoneBar
        menu={
          <Button variant="glass" size="icon-lg" aria-label="Menu" title="Menu">
            <MenuIcon />
          </Button>
        }
      />
    </>
  );
}

// w-60, and w-70 from lg, where the page has room to spare. The Toast region
// (Toast.tsx, left-63 / lg left-73) centres on what is right of it, so change
// both together.
function Sidebar({ children }: { children: ReactNode }) {
  return (
    <aside className="sticky top-(--edge-top) hidden h-[calc(100dvh-var(--edge-top)-var(--edge-bottom))] w-60 shrink-0 flex-col overflow-y-auto border-r border-border bg-paper p-4 md:flex lg:w-70">
      {children}
    </aside>
  );
}

// The logo scrolls away with the page; the Menu stays (PhoneTopBar).
function PhoneBar({ menu }: { menu: ReactNode }) {
  return (
    <header
      data-layout-phone-bar
      className="flex h-14 shrink-0 items-center px-4 md:hidden"
    >
      <LogoLink height={36} />
      <PhoneTopBar end={menu} />
    </header>
  );
}

/**
 * CSS that hides the layout's phone bar while the open group's own bar
 * ("‹" and "⋯", GroupHeader) is in the page, or null off a group
 * path. CSS, so the swap happens as the group streams in, and a loading group
 * or a 404 keeps this bar. Matched by the group id: a group page left for
 * another page stays mounted but hidden (cacheComponents' <Activity>), its
 * bar included, so a bare `[data-group-phone-bar]` would also match there.
 * `groupId` is a validated UUID (groupIdFromPath), safe inside the selector.
 */
export function hidePhoneBarCss(groupId: string | null): string | null {
  return groupId
    ? `body:has([data-group-phone-bar="${groupId}"]) [data-layout-phone-bar] { display: none; }`
    : null;
}

function LogoLink({
  height = 28,
  onNavigate,
}: {
  height?: number;
  onNavigate?: () => void;
}) {
  return (
    <DialogLink
      href="/"
      aria-label="Shinn home"
      onClick={onNavigate}
      className={cx(
        "inline-flex min-h-11 items-center rounded-md text-ink",
        FOCUS_RING,
      )}
    >
      <Logo height={height} aria-hidden="true" />
    </DialogLink>
  );
}

export type NavContentProps = {
  /** Missing: not known yet, shown as where signing in is off. */
  account?: AccountStatus;
  /** null: this device's list is not read yet (server render, hydration). */
  groups: readonly RecentGroup[] | null;
  currentId: string | null;
  /**
   * The page behind has its own button to create a group when there are none
   * (Home's first visit), so this one is left out then.
   */
  newGroupOnPage?: boolean;
  /** Called when a link is followed (the Drawer closes). */
  onNavigate?: () => void;
};

/**
 * Logo, New group, this device's groups, who is signed in or the offer to
 * sign in, the theme choice and the About link, in the sidebar and the Drawer.
 * Where signing in is off, a note about the list stands above the About link. With no groups the
 * note goes, and on Home the sidebar's New group too (newGroupOnPage); while
 * the list is not read yet both stay, or they would jump in for everyone who
 * has groups.
 */
export function NavContent({
  account,
  groups,
  currentId,
  newGroupOnPage = false,
  onNavigate,
}: NavContentProps) {
  const noGroups = groups?.length === 0;
  // Rendered twice (sidebar and Drawer), so no fixed id.
  const headingId = useId();
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <nav aria-label="Groups" className="flex flex-1 flex-col gap-6">
      <LogoLink onNavigate={onNavigate} />
      {!(noGroups && newGroupOnPage) && (
        <DialogLink
          href="/groups/new"
          onClick={onNavigate}
          className={buttonClassName({ className: "w-full" })}
        >
          <PlusIcon />
          New group
        </DialogLink>
      )}
      {groups && groups.length > 0 && (
        <section aria-labelledby={headingId} className="flex flex-col gap-2">
          <h2 id={headingId} className="px-3 text-sm font-semibold text-muted">
            Your groups
          </h2>
          <ul id={listId} className="flex flex-col gap-1">
            {shownGroups(groups, expanded, currentId).map((group) => {
              const current = group.id === currentId;
              return (
                <li key={group.id}>
                  <DialogLink
                    href={`/groups/${group.id}`}
                    aria-current={current ? "page" : undefined}
                    // The name stops at 2 lines; the whole name on hover.
                    title={group.name}
                    onClick={onNavigate}
                    className={cx(
                      // The time goes under the name, so a long name gets the
                      // row's whole width.
                      "flex min-h-11 flex-col justify-center rounded-md px-3 py-2 text-ink hover:bg-field",
                      FOCUS_RING,
                      current && "bg-field font-semibold",
                    )}
                  >
                    {/* leading-7: the clamp cuts off what sticks out of a
                        line, and Burmese needs more than 24px. */}
                    <span className="line-clamp-2 leading-7 break-words">
                      {group.name}
                    </span>
                    <UpdatedDay updatedAt={group.updatedAt} />
                  </DialogLink>
                </li>
              );
            })}
          </ul>
          {shownGroups(groups, false, currentId).length < groups.length && (
            <GroupsFoldButton
              listId={listId}
              count={groups.length}
              expanded={expanded}
              onExpandedChange={setExpanded}
            />
          )}
        </section>
      )}
      <div className="mt-auto flex flex-col gap-4">
        {account?.account ? (
          <AccountButton account={account.account} onNavigate={onNavigate} />
        ) : (
          // Home's first visit has its own line.
          account?.enabled &&
          !(noGroups && newGroupOnPage) && (
            <SignIn kind={noGroups ? "first" : "nav"} />
          )
        )}
        <ThemeChoice />
        <div className="flex flex-col gap-1">
          {!noGroups && !account?.enabled && (
            <p className="text-sm text-muted">
              This list is only in this browser and can be cleared. Keep each
              group&apos;s link in your chat.
            </p>
          )}
          <AboutLink onNavigate={onNavigate} />
        </div>
      </div>
    </nav>
  );
}
