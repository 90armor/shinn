import { NotFoundView } from "@/components/NotFoundView";
import { ForgetMissingGroup } from "@/features/group/ForgetMissingGroup";

// notFound() in page.tsx (a missing or malformed group id) lands here, so the
// heading matches the tab title, "Group not found" (groupTitle.ts). Under
// Cache Components it comes after the shell, so the status is 200 + noindex
// (docs/FEATURE_PATTERN.md › Pages that read the DB). ForgetMissingGroup
// drops the group from this device's lists.
export default function GroupNotFound() {
  return (
    <NotFoundView
      title="Group not found"
      text="This link doesn't open a group. Check that the whole link was copied, or ask for it again."
    >
      <ForgetMissingGroup />
    </NotFoundView>
  );
}
