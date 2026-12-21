import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClassName } from "./Button";
import { PlusIcon } from "./Icons";

/**
 * A 404 page's body: a decorative 404, the heading, one line on what to do,
 * and the two ways on as buttons (stacked full width on phones). No card:
 * centred in the main area like the home welcome (PR G mockup). `children`
 * go after the buttons (e.g. a client effect that renders nothing).
 */
export function NotFoundView({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10 sm:py-16">
      <div className="flex w-full max-w-md flex-col items-center gap-3 text-center">
        <p
          aria-hidden="true"
          className="text-5xl leading-none font-semibold tracking-tight text-border-strong sm:text-6xl"
        >
          404
        </p>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-muted">{text}</p>
        <div className="mt-2 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <Link href="/" className={buttonClassName()}>
            Go to your groups
          </Link>
          <Link
            href="/groups/new"
            className={buttonClassName({ variant: "secondary" })}
          >
            <PlusIcon />
            New group
          </Link>
        </div>
        {children}
      </div>
    </main>
  );
}
