# UI decisions

Index and where to add entries: [docs/decisions.md](../decisions.md).

## Design tokens

- Design palette: calm, warm-neutral base (paper `#faf8f4`, ink `#23201c`) with a slate-teal primary (`#2f5d62`) — deliberately not the usual blue/green/purple app look. Money states use earthy hues: `owe` clay, `owed` sage. `danger` is a deep wine (`#9b2335`), darker and cooler than clay, so "you owe money" never reads as "error/destructive"; both are always paired with text, never color alone.
- `owe` and `owed` were darkened slightly from the starting values (`#b0573f` → `#a44f39`, `#4f7a5e` → `#487057`) because they measured 4.13:1 and 4.23:1 on their own `*-subtle` backgrounds; they now pass 4.5:1 on paper, surface and subtle backgrounds.
- Two border tokens: `border` (`#e4ded4`, 1.34:1) is decorative only (cards, table rows — WCAG 1.4.11 does not require 3:1 there); `border-strong` (`#8c8479`, ≥3.48:1) is for inputs and other controls whose boundary must be seen.
- Light mode only for now. Tokens use semantic names (`surface`, `ink`, `owe`), not hue names, so a dark theme can later redefine the same tokens without touching components. The create-next-app dark-mode media query was removed.
- Tailwind's default palette is reset with `--color-*: initial` in `@theme`, so classes like `bg-zinc-50` or `text-black` produce nothing. `src/components/noRawColors.test.ts` also fails on raw hex, `bg-[#…]`-style arbitrary colors and default-palette class names in `src/components` and `src/app` (except `globals.css`), so mistakes fail CI instead of silently rendering unstyled.
- Raw-color scanner (chore/scan-features-for-raw-colors): `src/components/noRawColors.test.ts` now also scans `src/features` (`SCAN_DIRS`), with the same rules and no allowlist. This replaces the "scans `src/components` and `src/app` only" note in Known limitations (balance view) in balance-settle.md. No feature file had a raw or default-palette color, so no code changed.

### Light and dark themes

Shinn will offer a theme choice, System / Light / Dark, kept in localStorage on this device (no database, no login), and each semantic token gets a light and a dark value so components keep their classes; this supersedes "Light mode only for now" above. Planned PRs, in order: tokens + a contrast test → the dark palette → the theme toggle + a no-flash script + E2E → per-component fixes. Why: user's choice, as UI polish to the 7 v1 features (README › v1 Scope), not an 8th feature. (chore/v1-dark-mode-scope)

## Components

- Modal uses the native `<dialog>` element with `showModal()` — the browser provides focus trapping, Esc to close, top-layer stacking and `::backdrop`, with no new dependency. The open/close effect checks `dialog.open` first so React Strict Mode's double effect run does not throw `InvalidStateError`.
- Class names are joined with a tiny `cx` helper (`src/lib/cx.ts`) instead of adding `clsx` / `tailwind-merge`.
- `buttonClassName()` hover classes use `not-disabled:hover:` instead of `enabled:hover:`. `:enabled` never matches an `<a>`, so links styled as buttons (the home page "Create a group") got no hover. `:not(:disabled)` matches links and enabled buttons and still skips a disabled `<button>`, so buttons look the same as before.
- `CheckboxGroup` (feat/checkbox-group) mirrors `RadioGroup` (fieldset + legend, hint/error via `aria-describedby` on the fieldset, uncontrolled `defaultChecked` so React 19's form reset restores submitted values) for the expense "Shared by" field. `aria-invalid` sits on each checkbox, not the fieldset: a plain fieldset has the `group` role, which does not support `aria-invalid`, while `checkbox` does (RadioGroup can put it on the fieldset only because that has `role="radiogroup"`).
- Option groups overflow (fix/option-group-overflow): a member name of 100 characters with no spaces made the RadioGroup and CheckboxGroup options overflow and get clipped (seen in the Add expense Modal). Root cause, from the specs: the HTML UA stylesheet gives `fieldset` `min-inline-size: min-content` (HTML Standard › Rendering › "The fieldset and legend elements"; Tailwind 4.3.3 preflight does not reset it), and `overflow-wrap: break-word` (`break-words`) does not lower min-content (CSS Text 3 §5.4: its soft wrap opportunities "are not considered when calculating min-content intrinsic sizes"). So each fieldset was as wide as its longest unbreakable label. Fix: `min-w-0` on both fieldsets. The option `<label>` itself needs nothing: it has `min-w-11`, an explicit min-width, which replaces a flex item's `min-width: auto` (CSS Flexbox §4.5), so it can shrink to the line. RadioGroup also needed its text in a `<span className="min-w-0 break-words">` and `shrink-0` on the input: the bare text was an anonymous flex item with `min-width: auto` (= the longest word), so even in a narrower box it could not wrap (confirmed in Chrome DevTools). CheckboxGroup already had that markup (`break-words` on the label, inherited by its `min-w-0` span), so only its fieldset changed; that it then wraps is inferred from source and spec, not checked in a browser. `break-words` is kept (it still emits `overflow-wrap: break-word`), although Tailwind 4.3 names `wrap-break-word` as the canonical class, to match the existing code. Not `wrap-anywhere`: it would hide the fieldset cause instead of fixing it. The node tests only assert these classes; the layout is checked by hand. Table, Modal and feature code are unchanged; long names in Table cells are a separate, accepted case.

## /dev/components

- `/dev/components` is a dev-only component preview: the page calls `notFound()` when `process.env.NODE_ENV === "production"` (inlined at build), so a production build prerenders it as a 404. It is not linked from anywhere.

## Observed build cache

- Observed, cause unconfirmed: after editing `src/app/globals.css`, `next dev` and `next build` kept serving the old stylesheet until `.next/cache/turbopack` (dev: `.next/dev/cache/turbopack`) was moved aside and the app rebuilt. CI and Docker builds start with no cache, so they were not affected.
