/**
 * Key for "same name in one group": NFC, trimmed, whitespace runs collapsed to
 * one space, lowercased with `toLowerCase` (locale-independent on purpose).
 * Stored by the member service only; the Create group chips use it too, to
 * refuse a name twice. Its own zod-free file, so client code can import it
 * without pulling zod into the browser bundle. Known limitation: NFC does not
 * unify every Burmese spelling variant, and U+200B is not whitespace here.
 */
export function memberNameKey(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}
