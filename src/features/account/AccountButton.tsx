"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useState } from "react";
import { leaveDialogFirst } from "@/components/backButton";
import { Button } from "@/components/Button";
import { CONNECTION_ERROR } from "@/components/keepFormOnFailure";
import { Modal } from "@/components/Modal";
import { useToast, type ShowToast } from "@/components/Toast";
import { cx } from "@/lib/cx";
import { initials } from "@/lib/initials";
import { appError } from "@/lib/appError";
import { fail, type Result } from "@/lib/result";
import type { AccountStatus } from "./accountStatus";
import { deleteAccountAction, signOutAction } from "./actions";
import { accountSync } from "./useAccount";

type Account = NonNullable<AccountStatus["account"]>;
/** How the account is left, once the server has done it. */
type Left = "signed-out" | "deleted";
type LeaveState = { error: string | null; left: Left | null };

/** One of the two ways out, as an action for useActionState. */
const leaving =
  (action: () => Promise<Result<null>>, left: Left) =>
  async (): Promise<LeaveState> => {
    try {
      const result = await action();
      return result.ok
        ? { error: null, left }
        : { error: result.error.message, left: null };
    } catch (error) {
      console.error("[account] the action's request failed", error);
      return { error: CONNECTION_ERROR, left: null };
    }
  };

const NOT_LEFT: LeaveState = { error: null, left: null };

/**
 * Signing out empties this device's list, so what the account does not have
 * yet goes there first; if that fails the person stays signed in, or a group's
 * only link would be gone. For the same reason the list stays when the session
 * had already ended: the account may be deleted. The check then takes the
 * account's row and this dialog off the page, so a toast says it.
 */
async function saveThenSignOut(showToast: ShowToast): Promise<Result<null>> {
  const outcome = await accountSync.check();
  if (outcome === "signed-in") return signOutAction();
  if (outcome === "signed-out") {
    showToast(
      "You were already signed out. The list on this device was kept.",
      "failed",
    );
    return fail(appError("NOT_FOUND", "Not signed in"));
  }
  return fail(
    appError(
      "UNEXPECTED",
      "Could not save this device's groups to your account, so you are still signed in. Check your connection and try again.",
    ),
  );
}

/** Who is signed in, under the groups list; opens the account's dialog. */
export function AccountButton({
  account,
  onNavigate,
}: {
  account: Account;
  /** Called when signing out goes Home (the Drawer closes). */
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-11 items-center gap-3 rounded-md px-1 py-1 text-left hover:bg-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-field text-sm font-semibold"
        >
          {initials(account.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block leading-7 font-medium break-words">
            {account.name}
          </span>
          <span className="block text-sm text-muted">
            Groups saved to account
          </span>
        </span>
      </button>
      <AccountDialog
        account={account}
        open={open}
        onClose={() => setOpen(false)}
        onNavigate={onNavigate}
      />
    </>
  );
}

export type AccountView = "account" | "delete";

function AccountDialog({
  account,
  open,
  onClose,
  onNavigate,
}: {
  account: Account;
  open: boolean;
  onClose: () => void;
  onNavigate?: () => void;
}) {
  const formId = useId();
  const showToast = useToast();
  const [view, setView] = useState<AccountView>("account");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setView("account");
  }
  const [signOut, signOutNow, signingOut] = useActionState(
    leaving(() => saveThenSignOut(showToast), "signed-out"),
    NOT_LEFT,
  );
  const [deletion, deleteNow, deleting] = useActionState(
    leaving(deleteAccountAction, "deleted"),
    NOT_LEFT,
  );
  // The state the user closed the dialog on keeps its error hidden on reopen.
  const [dismissed, setDismissed] = useState<LeaveState[]>([]);
  const state = view === "account" ? signOut : deletion;
  const left = signOut.left ?? deletion.left;
  const busy = signingOut || deleting || left !== null;

  return (
    <>
      {left && <LeaveAccount left={left} onNavigate={onNavigate} />}
      <Modal
        lazy
        open={open}
        onClose={() => {
          onClose();
          // The card closes as it is; opening sets the view.
          if (view !== "delete") setView("account");
          setDismissed([signOut, deletion]);
        }}
        title={view === "account" ? "Your account" : "Delete account?"}
        confirm={view === "delete"}
        actions={
          // Keys as in EditGroupForm: the focus stays on the first button.
          view === "account" ? (
            <>
              <Button
                key="switch-view"
                variant="danger-soft"
                className="sm:mr-auto"
                disabled={busy}
                onClick={() => setView("delete")}
              >
                Delete account…
              </Button>
              <Button
                key="sign-out"
                type="submit"
                form={formId}
                variant="secondary"
                disabled={busy}
              >
                {signingOut ? "Signing out…" : "Sign out"}
              </Button>
            </>
          ) : (
            <>
              <Button
                key="switch-view"
                variant="secondary"
                disabled={busy}
                onClick={() => setView("account")}
              >
                Cancel
              </Button>
              <Button
                key="delete"
                type="submit"
                form={formId}
                variant="danger"
                disabled={busy}
              >
                {deleting ? "Deleting…" : "Delete"}
              </Button>
            </>
          )
        }
      >
        <form
          id={formId}
          action={view === "account" ? signOutNow : deleteNow}
          className="flex flex-col gap-4"
        >
          <AccountDetails
            account={account}
            view={view}
            error={dismissed.includes(state) ? null : state.error}
          />
        </form>
      </Modal>
    </>
  );
}

/** The dialog's words. */
export function AccountDetails({
  account: { name, email },
  view,
  error,
}: {
  account: Account;
  view: AccountView;
  error: string | null;
}) {
  return (
    <>
      {error && (
        <p
          role="alert"
          className="rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium break-words text-danger"
        >
          Error: {error}
        </p>
      )}
      <div>
        <p className="font-semibold break-words">{name}</p>
        <p className={cx("text-sm text-muted", email && "break-all")}>
          {email ? `${email} · Google` : "Google"}
        </p>
      </div>
      <p className="text-sm text-muted">
        {view === "account"
          ? "Signing out takes your groups off this device. They stay in your account."
          : "Your name, email and saved list are deleted from Shinn, and you are signed out everywhere. The groups themselves stay for everyone with their link, and in the list on this device."}
      </p>
    </>
  );
}

/**
 * Mounted once the server has signed the person out or deleted the account:
 * tells this browser, and after signing out goes Home, so no group stays on a
 * shared screen. A child component for useRouter, as LeaveDeletedGroup.
 * Renders nothing; what it changes takes the account's row, and this, away.
 */
function LeaveAccount({
  left,
  onNavigate,
}: {
  left: Left;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const showToast = useToast();
  useEffect(() => {
    if (left === "signed-out") {
      // Off the open dialog's history entry first, or the page left would
      // stay one Back away.
      const goHome = () => router.replace("/");
      if (!leaveDialogFirst(goHome)) goHome();
      onNavigate?.();
    }
    accountSync.leave({ clearList: left === "signed-out" });
    showToast(left === "signed-out" ? "Signed out" : "Account deleted");
  }, [left, onNavigate, router, showToast]);
  return null;
}
