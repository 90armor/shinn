/**
 * Closes the dialogs still open in a part of the page that was just hidden: a
 * modal one would be drawn nowhere and still block the whole page. As its ✕
 * does, so what was typed is kept.
 */
export function closeDialogsIn(hidden: ParentNode): void {
  for (const dialog of hidden.querySelectorAll<HTMLDialogElement>(
    "dialog[open]",
  ))
    dialog.close();
}
