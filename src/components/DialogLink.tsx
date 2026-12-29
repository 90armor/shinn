"use client";

import Link from "next/link";
import { useRef, type ComponentProps } from "react";
import { leaveDialogFirst } from "./backButton";

/**
 * next/link for a link that can be inside a dialog (the phone Menu, the ⋯
 * sheet). An open dialog has a history entry of its own: the link first steps
 * off it and then follows itself, so Back on the next page returns here in one
 * press. Outside a dialog it is a plain Link.
 */
export function DialogLink(
  props: Omit<ComponentProps<typeof Link>, "ref" | "onNavigate">,
) {
  const link = useRef<HTMLAnchorElement>(null);
  return (
    <Link
      {...props}
      ref={link}
      onNavigate={(event) => {
        // A click again, not useRouter, which throws where there is no router
        // (unit tests).
        if (leaveDialogFirst(() => link.current?.click()))
          event.preventDefault();
      }}
    />
  );
}
