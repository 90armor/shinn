# Design System

Tokens live in `src/app/globals.css` (`@theme`). Components live in `src/components`. Preview everything at `/dev/components` (dev only; 404 in production).

## Rules

- Use token classes (`bg-surface`, `text-ink`, `border-border-strong`, …) and `src/components`. No raw colors, no `bg-[#…]`, no Tailwind default palette — the default palette is reset (`--color-*: initial`) and `src/components/noRawColors.test.ts` fails the build on violations.
- Never use color as the only signal. Pair `owe` / `owed` / `warning` / `danger` with text ("You owe", "Error:") or a sign (`−` / `+`).
- `owe` is for money, `danger` is for destructive actions and errors. Don't swap them.
- `border` is decorative (cards, table rows). Fields (Input, DatePicker, RadioGroup and CheckboxGroup options) have no border: a `bg-field` fill, `bg-surface` while focused, `opacity-60` and `text-muted` when disabled, a 1px edge only in forced-colors mode (`forced-colors:border`), and an error is `inset-ring-2 inset-ring-danger` (no layout shift); a group of pills is the exception: its legend turns `text-danger` over the one error line and the pills keep their look. A large Input (Amount) has a normal-weight placeholder, so an empty field never looks filled. `border-strong` (≥ 3:1) is for control outlines (the sheet's grab handle). The date picker's today mark is `primary` text with a `primary` dot, plus an edge in forced-colors mode. RadioGroup and CheckboxGroup with `appearance="pills"` (Add expense's Paid by and Shared by) are rounded pills on `bg-field`; 36px tall with a 44px hit area; a chosen pill is `bg-chosen` with bold ink text and a ✓ (grey, not `primary`, so a form is not full of black), and has the focus ring but no `bg-surface` focus fill (it covers the native input). The selected segment of a SegmentedControl has no outline: a `bg-segment` fill, `shadow-segment` and bold text; forced-colors mode adds an outline. The open tab of `Tabs` is ink, semibold text with a 2px `primary` bar under it (forced-colors mode: underlined), on one thin `border` line under the row. Buttons are full-round (`rounded-full`), so they never look like the `rounded-md` fields; a button with only an icon uses `size="icon"` (a circle). The secondary button has no border either: a `bg-button` fill, one step stronger than a field, `bg-button-hover` on hover, an edge only in forced-colors mode. A hover or "you are here" background (the sidebar's open group, a date picker day) is `bg-field`, never `paper` or `surface`: in dark those sit 1.1:1 apart, and paper is darker than surface. A chip on a field is `bg-segment`. Use SegmentedControl for 2–4 short exclusive options inside a form (Currency, Split, Theme), and `Tabs` (underline tabs, tab semantics) to switch between views of one page (the group page); a tab's count is a round `bg-field` badge, muted, ink and bold on the open tab (never `primary`). A settings-style form (Create group) uses rows: `layout="row"` on Input / SegmentedControl, or `FieldRow` for a custom control, inside a `border-t border-border` container; label + hint left, control right, wrapping on a phone.
- Phones (below `sm`): a Modal is a bottom sheet (swipe down on its handle or title closes it; its ✕ stays), `Tabs` spread across the width (14px text) and slide sideways under about 360px, the page's main action is full width (Add expense, the home page's first-visit Create a group; on New group, Cancel and Create group share the row), and cards and pages use less padding (`p-4 sm:p-6`, `py-6 sm:py-16`).
- Below `md`, where the sidebar takes over: with groups, the home page's New group is a fixed bottom bar (`bg-paper border-t`; the page keeps room for it).
- Icons in buttons: the icon alone only where its meaning is plain (☰ Menu, ✕ Close, ⋯, Copy link, Edit), with `aria-label` and `title`; otherwise the icon before the word (+ Add expense, bin Delete…). Save, Back, confirm buttons and Mark as paid stay text only. A dialog's or the drawer's ✕ is a `quiet` Button with `size="icon"` (a 44px circle, round hover fill) at the top right; a Modal's footer holds only its actions.
- Feedback after a save is a toast (`useToastOnSuccess` / `useToast`): one short past-tense line ("Expense added"), bottom centre, 4 s, `bg-ink` + `text-paper`, at most one action (Undo). Errors stay in the form as an alert, never a toast, with three exceptions, all because no form is left to hold it: the toast's own Undo failing (an "Error: …" toast), the Restore button of a deleted expense or group (the same "Error: …" toast), and Mark as paid on a line whose payments changed since the page loaded (a "Not saved: …" toast; the refreshed list usually no longer has the line). It waits while hovered or focused, and leaves when a dialog opens, so it does not cover that dialog's button; a toast that says something failed is shown with `"failed"` and stays. Its Undo button's focus ring is `outline-paper`, because `focus` does not show on the `ink` fill.
- Loading: grey `Skeleton` blocks in the shape of what comes (`GroupPageSkeleton`), hidden from screen readers next to a `sr-only` status text; no spinner.
- Touch targets are at least 44px (`min-h-11`). The exception looks smaller and stretches its hit area to 44px with a `before:` layer: MemberChipsInput's × (24px), the 36px segments of a small SegmentedControl (Theme, Currency), whose hit areas cover the 44px bar, the 36px name pills (Paid by, Shared by; rows `gap-2` apart), and the About page's email link inside its sentence. Such hit areas must not overlap: where the small controls wrap, the row gap makes each row at least 44px (MemberChipsInput: 32px chips + `gap-y-3`). Every interactive element shows a focus ring: `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`.
- Light and dark themes: each semantic color token (and each shadow color) is `light-dark(<light>, <dark>)` in `globals.css`, so components keep the same classes. The theme is switched only by the `color-scheme` rules on `:root`: System by default (`color-scheme: light dark` follows the OS with no script), Light or Dark with `data-theme="light"` / `"dark"` on `<html>`, set by the Theme control at the bottom of the sidebar (`src/features/theme/ThemeChoice.tsx`, also on `/dev/components`) and, before first paint, by the inline script in `src/app/layout.tsx`. Never set the theme any other way (an inline style or `style.colorScheme` would not switch the lowered tokens). `src/app/tokens.test.ts` checks the contrast pairs in both themes and fails on a token with no dark value. In dark, `on-primary` is dark text on the light `primary` and `danger` buttons. Dim with `scrim` (`backdrop:bg-scrim/40`), never `ink`: ink is light in dark.
- Join classes with `cx` from `src/lib/cx.ts`.
- Long text (a description can be 100 characters with no spaces; new names are capped at 40/60, but older rows can still hold 100) goes in a `min-w-0 break-words` element. A `<fieldset>` also needs `min-w-0`: its browser default is `min-inline-size: min-content`, and `break-words` does not lower min-content. Text that should break only between its parts ("A pays B", "Paid by Su · split 4 ways") puts each part in an `inline-block max-w-full` span: a part moves to the next line whole, and only a part longer than the line breaks inside. Names are never cut with "…".

## Color tokens

| Token            | Light     | Dark      | Use                                              |
| ---------------- | --------- | --------- | ------------------------------------------------ |
| `paper`          | `#fafafa` | `#0a0a0a` | Page background                                  |
| `surface`        | `#ffffff` | `#161616` | Cards, modals, tables; focused field             |
| `field`          | `#efefef` | `#262626` | Field fill; hover and open-group fill            |
| `segment`        | `#ffffff` | `#434343` | Selected segment / open tab; chip on a field     |
| `button`         | `#e4e4e4` | `#363636` | Secondary button                                 |
| `button-hover`   | `#d8d8d8` | `#434343` | Hover for the secondary button                   |
| `chosen`         | `#d4d4d4` | `#4a4a4a` | Chosen name pill (with ✓ and bold text)          |
| `border`         | `#e5e5e5` | `#2a2a2a` | Decorative dividers                              |
| `border-strong`  | `#858585` | `#7d7d7d` | Control outlines (sheet grab handle)             |
| `ink`            | `#17181a` | `#ededed` | Main text                                        |
| `muted`          | `#666666` | `#a0a0a0` | Secondary text, hints, table headers             |
| `primary`        | `#17181a` | `#ededed` | Primary actions, links (near-black / near-white) |
| `primary-hover`  | `#333438` | `#ffffff` | Hover for primary                                |
| `on-primary`     | `#ffffff` | `#0a0a0a` | Text on `primary` and `danger`                   |
| `owe`            | `#a44f39` | `#eaa287` | Money you owe (clay)                             |
| `owe-subtle`     | `#f6e9e4` | `#3b2720` | Background behind `owe` text                     |
| `owed`           | `#487057` | `#94c4a4` | Money owed to you (sage)                         |
| `owed-subtle`    | `#e8f0ea` | `#1e2b25` | Background behind `owed` text                    |
| `warning`        | `#8a5a00` | `#e2b45c` | Warnings (amber)                                 |
| `warning-subtle` | `#fbf0d9` | `#352b17` | Background behind `warning` text                 |
| `danger`         | `#9b2335` | `#e47788` | Destructive actions, errors (wine)               |
| `danger-hover`   | `#7f1c2b` | `#ec95a3` | Hover for danger                                 |
| `danger-subtle`  | `#f8e6e8` | `#3a2429` | Background behind `danger` text                  |
| `focus`          | `#17181a` | `#ededed` | Focus ring                                       |
| `scrim`          | `#17181a` | `#000000` | Overlay behind modals; never text                |

Other tokens: `rounded-sm` / `rounded-md` / `rounded-lg`, `shadow-card`, `shadow-segment` (the selected segment / open tab lift), `shadow-modal` (black, stronger in dark), `font-sans` (Geist), `font-mono` (Geist Mono).
