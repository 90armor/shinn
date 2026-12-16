import Link from "next/link";
import { buttonClassName } from "@/components/Button";
import { Card } from "@/components/Card";
import { Logo } from "@/components/Logo";
import { RecentGroupsSection } from "@/features/group/RecentGroupsSection";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-6 sm:py-16">
      <Card className="flex w-full max-w-md flex-col items-center gap-6 text-center">
        <div>
          <h1>
            <Logo height={48} className="mx-auto" />
          </h1>
          <p className="mt-2 text-muted">
            Split group expenses and see who owes whom.
          </p>
        </div>
        <Link
          href="/groups/new"
          className={buttonClassName({
            size: "lg",
            className: "w-full sm:w-auto",
          })}
        >
          Create a group
        </Link>
        <RecentGroupsSection />
      </Card>
    </main>
  );
}
