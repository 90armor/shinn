"use client";

import Link from "next/link";
import { Button, buttonClassName } from "@/components/Button";
import { Card } from "@/components/Card";

// Error boundary for every page under the root layout. Never shows the error
// itself: server errors arrive as a generic message + digest in production,
// and the details are already in the server log (error.md › Props).
export default function ErrorPage({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <main className="flex flex-1 items-start justify-center px-4 py-6 sm:py-16">
      <Card className="flex w-full max-w-md flex-col gap-4">
        <h1 className="text-2xl font-semibold">Something went wrong</h1>
        <p className="text-muted">
          Please try again. If it keeps happening, come back later.
        </p>
        <div className="flex flex-wrap gap-2">
          {/* retry() re-fetches and re-renders the page (reset() would not). */}
          <Button onClick={() => retry()}>Try again</Button>
          <Link href="/" className={buttonClassName({ variant: "secondary" })}>
            Go to the home page
          </Link>
        </div>
      </Card>
    </main>
  );
}
