import type { Metadata } from "next";
import { NotFoundView } from "@/components/NotFoundView";
import { ForgetMissingGroup } from "@/features/group/ForgetMissingGroup";

// Shown for unknown URLs. A missing or malformed group id has its own,
// groups/[id]/not-found.tsx ("Group not found", like its tab title).
// ForgetMissingGroup stays here too: it does nothing off a group path.
// The tab says what the heading says (the layout template adds " · Shinn").
export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <NotFoundView
      title="Page not found"
      text="This page does not exist. If you opened a group link, check that the whole link was copied, or ask for it again."
    >
      <ForgetMissingGroup />
    </NotFoundView>
  );
}
