"use client";

import Image from "next/image";
import { useState, useSyncExternalStore } from "react";
import { Button, buttonClassName } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { isInAppBrowser } from "./inAppBrowser";

const never = () => () => {};

/** False on the server; see isInAppBrowser. */
const useInAppBrowser = () =>
  useSyncExternalStore(
    never,
    () =>
      isInAppBrowser(
        navigator.userAgent,
        window.matchMedia("(display-mode: standalone)").matches,
      ),
    () => false,
  );

export type SignInProps = {
  /**
   * nav: under the sidebar's and the Menu's list; home: a card under Home's
   * list on a phone, where the sidebar is not; first: a line, for someone with
   * no groups here.
   */
  kind: "nav" | "home" | "first";
};

/** The offer to sign in, and the dialog that says what it does. */
export function SignIn({ kind }: SignInProps) {
  const [open, setOpen] = useState(false);
  const inApp = useInAppBrowser();
  const button = (
    <Button
      variant="secondary"
      className={kind === "home" ? "shrink-0" : undefined}
      onClick={() => setOpen(true)}
    >
      Sign in
    </Button>
  );
  return (
    <>
      {kind === "nav" && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            Your groups are only in this browser. Sign in to keep them on every
            device.
          </p>
          {button}
        </div>
      )}
      {kind === "home" && (
        <div className="flex items-center gap-3 rounded-card border border-border bg-surface px-5 py-4 md:hidden">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">Keep your groups</h2>
            <p className="text-sm text-muted">
              This list is only in this browser. Sign in to see it on every
              device.
            </p>
          </div>
          {button}
        </div>
      )}
      {kind === "first" && (
        <p className="text-sm text-muted">
          Used Shinn before?{" "}
          <button
            type="button"
            onClick={() => setOpen(true)}
            // before: makes the tap area 44px tall without a taller line.
            className="relative rounded-md font-medium text-ink underline underline-offset-4 before:absolute before:-inset-x-2 before:-inset-y-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Sign in
          </button>
        </p>
      )}
      <Modal
        lazy
        open={open}
        onClose={() => setOpen(false)}
        title="Keep your groups"
      >
        <SignInOffer inApp={inApp} />
      </Modal>
    </>
  );
}

/** What is in the dialog: what signing in does, and the way to Google. */
export function SignInOffer({ inApp }: { inApp: boolean }) {
  return (
    <div className="flex flex-col gap-5">
      <p>
        Sign in to see your groups on every device, even if this browser forgets
        them.
      </p>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted">
        <li>The groups on this device are added to your account.</li>
        <li>Friends don&apos;t need an account. Links work as before.</li>
        <li>Shinn keeps only your name, email and account ID from Google.</li>
      </ul>
      {inApp && (
        <p className="rounded-md bg-field p-3 text-sm">
          Google may not let you sign in inside this app. Open Shinn in Safari
          or Chrome first.
        </p>
      )}
      {/* A plain link: next/link would fetch it ahead, and the site's CSP
          stops a form that goes on to Google. */}
      <a
        href="/api/auth/google/start"
        className={buttonClassName({ size: "lg", className: "w-full" })}
      >
        <Image src="/google-g.svg" alt="" width={20} height={20} unoptimized />
        Continue with Google
      </a>
    </div>
  );
}
