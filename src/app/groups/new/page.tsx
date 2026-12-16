import type { Metadata } from "next";
import { CreateGroupForm } from "@/features/group/CreateGroupForm";

export const metadata: Metadata = { title: "New group" };

// Static page (no request data): the form posts to a Server Action.
export default function NewGroupPage() {
  return (
    <main className="flex flex-1 items-start justify-center px-4 py-12 sm:px-12 sm:py-16">
      <div className="flex w-full max-w-2xl flex-col gap-7">
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-muted">Step 1 of 2</p>
          <h1 className="text-2xl font-semibold">New group</h1>
          <p className="text-muted">
            Name it and add who&apos;s in it. Next you&apos;ll add the first
            expense.
          </p>
        </div>
        <CreateGroupForm />
      </div>
    </main>
  );
}
