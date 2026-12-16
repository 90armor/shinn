import Link from "next/link";
import { buttonClassName } from "@/components/Button";
import { Card } from "@/components/Card";
import { ForgetMissingGroup } from "@/features/group/ForgetMissingGroup";

// Shown for unknown URLs and for notFound() (a missing or malformed group id).
// Under Cache Components a group page's notFound() comes after the shell, so
// the status is 200 + noindex (docs/FEATURE_PATTERN.md › Pages that read the DB).
export default function NotFound() {
  return (
    <main className="flex flex-1 items-start justify-center px-4 py-6 sm:py-16">
      <Card className="flex w-full max-w-md flex-col gap-4">
        <h1 className="text-2xl font-semibold">Page not found</h1>
        <p className="text-muted">
          This page does not exist. If you opened a group link, check that the
          whole link was copied, or ask for it again.
        </p>
        <Link href="/" className={buttonClassName({ className: "self-start" })}>
          Go to the home page
        </Link>
        <ForgetMissingGroup />
      </Card>
    </main>
  );
}
