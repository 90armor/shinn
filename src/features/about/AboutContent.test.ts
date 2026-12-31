import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BACKUP_KEEP_DAYS, DELETED_KEEP_DAYS } from "@/lib/retention";
import { AboutContent, CONTACT_EMAIL } from "./AboutContent";
import { AboutLink } from "./AboutLink";

const html = renderToStaticMarkup(createElement(AboutContent));
/** The words as read: tags gone, spaces joined, entities back. */
const text = html
  .replace(/<[^>]+>/g, " ")
  .replace(/&#x27;/g, "'")
  .replace(/\s+/g, " ");

describe("AboutContent", () => {
  it("has one h1 and a heading per question, in order", () => {
    expect(html.match(/<h1[^>]*>([^<]*)<\/h1>/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>About Shinn<\/h1>/);
    expect(
      [...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]),
    ).toEqual([
      "Who can see a group",
      "What is stored",
      "When you delete something",
      "Contact",
    ]);
  });

  it("says anyone with the link can see and change a group", () => {
    expect(text).toContain(
      "Anyone with a group's link can see it and change it",
    );
  });

  it("says who you are in a group stays on this device", () => {
    expect(text).toContain(
      "On this device: the list of groups you opened here, who you are in each if you said so, and your theme choice.",
    );
  });

  it("says an account is a choice, what it keeps, and that it locks nothing", () => {
    expect(text).toContain("You need no account.");
    expect(text).toContain(
      "If you sign in, also your name, your email and the ID of your Google account, your list of groups and who you are in each if you said so.",
    );
    expect(text).toContain(
      "Signing in does not lock a group, and nobody in it sees your account.",
    );
    expect(text).toContain("a cookie that keeps you signed in");
  });

  it("says what deleting the account removes", () => {
    expect(text).toContain(
      "Deleting your account removes your name, email and saved list at once, and nobody can restore them.",
    );
  });

  // The number comes from the rule itself, so the page can't promise another.
  it("says how long a deleted expense or group can be restored", () => {
    expect(text).toContain(
      `A deleted expense or group can be restored for ${DELETED_KEEP_DAYS} days.`,
    );
  });

  it("says a deletion is removed for good after those days", () => {
    expect(text).toContain(
      `After ${DELETED_KEEP_DAYS} days, Shinn removes it for good the next time it clears old deletions.`,
    );
  });

  // Without this, "removed for good" would not be true.
  it("says a backup can hold a deletion for longer", () => {
    expect(text).toContain(
      `Backups can still hold what was deleted. A backup older than ${BACKUP_KEEP_DAYS} days is removed when a new one is made.`,
    );
  });

  it("says when a deleted expense can't come back", () => {
    expect(text).toContain(
      "An expense can't be restored if someone in it has been removed from the group since.",
    );
  });

  it("says who can restore a deleted group", () => {
    expect(text).toContain(
      "Anyone with the group's link can restore a deleted group.",
    );
  });

  it("says a removed member's name stays in the log", () => {
    expect(text).toContain("A removed member's name stays in the log too.");
  });

  it("says whoever runs the server can read it too", () => {
    expect(text).toContain(
      "Whoever runs the server can also read what is stored on it.",
    );
  });

  it("names the companies that run the server and keep the data", () => {
    expect(text).toContain(
      "Shinn runs on Vercel and keeps its data in a Turso database. They can hold copies of what is stored, such as logs and short-term backups.",
    );
  });

  it("gives the contact address as a mail link", () => {
    expect(html).toMatch(
      new RegExp(`<a [^>]*href="mailto:${CONTACT_EMAIL}"[^>]*>`),
    );
    expect(text).toContain(CONTACT_EMAIL);
  });
});

describe("AboutLink", () => {
  it("goes to /about", () => {
    const link = renderToStaticMarkup(createElement(AboutLink));
    expect(link).toMatch(/<a [^>]*href="\/about"[^>]*>About and privacy<\/a>/);
  });
});
