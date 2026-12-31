import type { ReactNode } from "react";
import { BACKUP_KEEP_DAYS, DELETED_KEEP_DAYS } from "@/lib/retention";

/** Shown to everyone on the About page (the user's choice, 2026-12-22). */
export const CONTACT_EMAIL = "phyonainghtun.itwk90@gmail.com";

/**
 * The About page's text. Every sentence is a promise about how the app works:
 * a change to what is stored, for how long, or who can see it changes this
 * page in the same PR (docs/decisions/ui.md › About page).
 */
export function AboutContent() {
  return (
    <article className="flex w-full max-w-2xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">About Shinn</h1>
        <p className="text-muted">
          Shinn splits group costs and shows who pays whom. You need no account.
          Signing in with Google is a choice, and only keeps your list of groups
          on every device.
        </p>
      </header>
      <Section title="Who can see a group">
        <p>
          Anyone with a group&apos;s link can see it and change it. They can
          also delete it. Share the link only with people in the group.
        </p>
        <p>
          Signing in does not lock a group, and nobody in it sees your account.
        </p>
        <p>Whoever runs the server can also read what is stored on it.</p>
      </Section>
      <Section title="What is stored">
        <p>
          On the server that runs Shinn: the group&apos;s name, its
          members&apos; names, expenses, payments and a log of changes. If
          something goes wrong, the server&apos;s error log can hold parts of
          these too.
        </p>
        <p>
          If you sign in, also your name, your email and the ID of your Google
          account, your list of groups and who you are in each if you said so.
          Shinn keeps nothing else that Google tells it.
        </p>
        <p>
          Shinn runs on Vercel and keeps its data in a Turso database. They can
          hold copies of what is stored, such as logs and short-term backups.
        </p>
        <p>
          On this device: the list of groups you opened here, who you are in
          each if you said so, and your theme choice. If you sign in, also your
          name and email, and a cookie that keeps you signed in. Signing out
          removes these and the list.
        </p>
        <p>Shinn has no ads and no tracking.</p>
      </Section>
      <Section title="When you delete something">
        <p>
          A deleted expense or group can be restored for {DELETED_KEEP_DAYS}{" "}
          days. Anyone with the group&apos;s link can restore a deleted group.
          An expense can&apos;t be restored if someone in it has been removed
          from the group since.
        </p>
        <p>
          After {DELETED_KEEP_DAYS} days, Shinn removes it for good the next
          time it clears old deletions. An expense you deleted before deleting
          its whole group is removed together with the group.
        </p>
        <p>
          Deleting your account removes your name, email and saved list at once,
          and nobody can restore them. The groups stay for everyone with their
          link.
        </p>
        <p>
          Backups can still hold what was deleted. A backup older than{" "}
          {BACKUP_KEEP_DAYS} days is removed when a new one is made.
        </p>
        <p>
          The log of changes keeps a short note of each change, such as a
          deleted expense&apos;s name, its amount and who paid, for as long as
          the group is stored. A removed member&apos;s name stays in the log
          too.
        </p>
      </Section>
      <Section title="Contact">
        <p>
          Questions, or a problem with your data? Write to{" "}
          {/* before: makes the tap area 44px tall without a taller line. */}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="relative rounded-md font-medium break-words before:absolute before:inset-x-0 before:-inset-y-3 text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}
