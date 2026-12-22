import Link from "next/link";
import { buttonClassName } from "@/components/Button";
import { DELETED_KEEP_DAYS } from "@/lib/retention";
import { RestoreGroupButton } from "./RestoreGroupButton";
import { RestoreUntil } from "./RestoreUntil";

/**
 * What a deleted group's link shows while it can still be restored, in place
 * of the 404; laid out like it (NotFoundView). It does not add the group to
 * this device's lists, nor drop it: its row there is a way back here. After a
 * restore the group page takes its place and adds it (RememberGroup).
 */
export function DeletedGroupPage({
  groupId,
  restoreUntil,
}: {
  groupId: string;
  restoreUntil: Date;
}) {
  return (
    <div className="my-auto flex w-full max-w-md flex-col items-center gap-3 text-center">
      <h1 className="text-2xl font-semibold">This group was deleted</h1>
      <p className="text-muted">
        Someone with the link deleted it. Deleted groups are kept for{" "}
        {DELETED_KEEP_DAYS} days.{" "}
        <RestoreUntil until={restoreUntil.toISOString()} />
      </p>
      <div className="mt-2 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <RestoreGroupButton groupId={groupId} />
        <Link href="/" className={buttonClassName({ variant: "secondary" })}>
          Go to your groups
        </Link>
      </div>
    </div>
  );
}
