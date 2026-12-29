import { DialogLink } from "@/components/DialogLink";

/**
 * The way to the About page: in the sidebar and the phone's Menu (under the
 * note), on the home page, and in an open group's phone "⋯" menu, where there
 * is no Menu.
 */
export function AboutLink({
  onNavigate,
}: {
  /** Called when the link is followed (the Drawer closes). */
  onNavigate?: () => void;
}) {
  return (
    <DialogLink
      href="/about"
      onClick={onNavigate}
      className="inline-flex min-h-11 items-center self-start rounded-md text-sm text-muted underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      About and privacy
    </DialogLink>
  );
}
