import Link from "next/link";
import { buttonClassName } from "@/components/Button";
import { PlusIcon } from "@/components/Icons";
import { ForgetMissingGroup } from "@/features/group/ForgetMissingGroup";

// Shown for unknown URLs and for notFound() (a missing or malformed group id).
// Under Cache Components a group page's notFound() comes after the shell, so
// the status is 200 + noindex (docs/FEATURE_PATTERN.md › Pages that read the DB).
// No card: centred in the main area like the home welcome (PR G mockup), the
// two ways on as buttons, stacked full width on phones.
export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10 sm:py-16">
      <div className="flex w-full max-w-md flex-col items-center gap-3 text-center">
        <p
          aria-hidden="true"
          className="text-5xl leading-none font-semibold tracking-tight text-border-strong sm:text-6xl"
        >
          404
        </p>
        <h1 className="text-2xl font-semibold">Page not found</h1>
        <p className="text-muted">
          This page does not exist. If you opened a group link, check that the
          whole link was copied, or ask for it again.
        </p>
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
        <ForgetMissingGroup />
      </div>
    </main>
  );
}
