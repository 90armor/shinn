"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "./Button";
import { CheckCircleIcon, CloseIcon, CrossCircleIcon } from "./Icons";
import { useRepeatTap } from "./repeatTap";

/** How long a plain toast stays (mockup C-States: "bottom centre, 4 s"). */
const TOAST_MS = 4000;
/** And one with a button, which takes longer to read and reach. */
const TOAST_ACTION_MS = 8000;

/**
 * How long a toast stays, or null: until it is dismissed or replaced, when it
 * says that something failed, as nothing else on the page says it.
 */
export function toastMs(extra?: ToastExtra): number | null {
  if (extra === "failed") return null;
  return extra ? TOAST_ACTION_MS : TOAST_MS;
}

/**
 * Wait before a toast shows, so the viewport has moved out of a Modal that
 * closes on the same save (see ToastProvider) and its live region is in the
 * page before the text arrives, which screen readers need to announce it.
 */
export const TOAST_DELAY_MS = 100;

export type ToastAction = {
  /** The visible word, e.g. "Undo". */
  label: string;
  /** The accessible name when the word alone is vague ("Undo payment"). */
  ariaLabel?: string;
  onAction: () => void;
};

/**
 * What a toast has besides its message: a button, or "failed" when it says
 * that something did not work: a red ✕ icon, and it stays until dismissed, also
 * when a dialog opens.
 */
export type ToastExtra = ToastAction | "failed";

export type ShowToast = (message: string, extra?: ToastExtra) => void;

type Toast = { id: number; message: string; extra?: ToastExtra };

// The no-op default lets components that show toasts render without the
// provider (unit tests render them alone).
const ToastContext = createContext<ShowToast>(() => {});

/** `showToast(message, extra?)`: a short note after a save or a copy. */
export function useToast(): ShowToast {
  return useContext(ToastContext);
}

export type ToastFor<S> =
  string | ((state: S) => { message: string; extra?: ToastExtra });

/**
 * Wraps a form action for useActionState: once it finishes without an error,
 * shows the toast. Called from the action, not from an effect, because a
 * save often unmounts the form that made it (a deleted row, a paid line).
 * Errors stay in the form, never in a toast (DESIGN_SYSTEM.md names the
 * exceptions).
 */
export function useToastOnSuccess<S extends { error: unknown }>(
  action: (prevState: S, formData: FormData) => Promise<S>,
  toast: ToastFor<S>,
): (prevState: S, formData: FormData) => Promise<S> {
  return toastOnSuccess(action, toast, useToast());
}

/** useToastOnSuccess without React: the wrapper itself. */
export function toastOnSuccess<S extends { error: unknown }>(
  action: (prevState: S, formData: FormData) => Promise<S>,
  toast: ToastFor<S>,
  showToast: ShowToast,
): (prevState: S, formData: FormData) => Promise<S> {
  return async (prevState, formData) => {
    const state = await action(prevState, formData);
    if (state.error === null) {
      const { message, extra } =
        typeof toast === "string" ? { message: toast } : toast(state);
      showToast(message, extra);
    }
    return state;
  };
}

/**
 * The topmost open modal <dialog>, or null. While a Modal is open the rest
 * of the page is inert (no clicks, hidden from screen readers), and nothing
 * can sit above the top layer, so the toast is rendered inside that dialog.
 */
export function topModalDialog(): Element | null {
  try {
    const open = document.querySelectorAll("dialog:modal");
    return open.length > 0 ? open[open.length - 1] : null;
  } catch {
    // A browser without :modal: only <dialog open>, the Modal and Drawer.
    const open = document.querySelectorAll("dialog[open]");
    return open.length > 0 ? open[open.length - 1] : null;
  }
}

/**
 * Holds the one toast (a new one replaces the old), bottom centre for
 * toastMs, centred on the main column from md (the sidebar, GroupsNav's
 * w-60, lg w-70, is left of it; in a dialog, on the window). A card in the
 * theme's colours: a status icon, the message, the action and a ✕. Its region
 * (role="status", polite) follows the topmost open Modal or Drawer, else the
 * body; `--toast-bottom` (globals.css) lifts it over a fixed bottom bar.
 * A dialog opening takes the toast away, or it would cover the dialog's
 * button; one that says something failed stays, as nothing else says it.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  // Hovered or focused: the toast waits, so its Undo can be reached (WCAG
  // 2.2.1); it gets the full time again when left.
  const [paused, setPaused] = useState(false);
  const [target, setTarget] = useState<Element | null>(null);
  const nextId = useRef(0);
  const isRepeatTap = useRepeatTap();
  const showTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Follows dialogs opening and closing (their `open` attribute), and an
  // open one leaving the page with its form (the Get started card's Add
  // expense, replaced after the first expense): hence childList too. The
  // same element again does not re-render.
  useEffect(() => {
    let last: Element | null = null;
    const update = () => {
      const dialog = topModalDialog();
      if (dialog && dialog !== last) {
        setToast((shown) => (shown?.extra === "failed" ? shown : null));
        setPaused(false);
      }
      last = dialog;
      setTarget(dialog ?? document.body);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!toast || paused) return;
    const ms = toastMs(toast.extra);
    if (ms === null) return;
    const timer = setTimeout(() => setToast(null), ms);
    return () => clearTimeout(timer);
  }, [toast, paused]);

  useEffect(() => () => clearTimeout(showTimer.current), []);

  const dismiss = () => {
    setToast(null);
    setPaused(false);
  };

  const showToast = useCallback<ShowToast>((message, extra) => {
    clearTimeout(showTimer.current);
    // Cleared first, so the same text twice is announced twice.
    setToast(null);
    showTimer.current = setTimeout(() => {
      nextId.current += 1;
      setToast({ id: nextId.current, message, extra });
    }, TOAST_DELAY_MS);
  }, []);

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      {target &&
        createPortal(
          <ToastViewport
            toast={toast}
            onAction={() => {
              // It can appear under a finger that taps Mark paid twice.
              if (isRepeatTap()) return;
              toastAction(toast)?.onAction();
              dismiss();
            }}
            onDismiss={dismiss}
            onPause={setPaused}
          />,
          target,
        )}
    </ToastContext.Provider>
  );
}

function toastAction(toast: Toast | null): ToastAction | undefined {
  return toast?.extra === "failed" ? undefined : toast?.extra;
}

export function ToastViewport({
  toast,
  onAction,
  onDismiss,
  onPause = () => {},
}: {
  toast: Toast | null;
  onAction: () => void;
  onDismiss: () => void;
  /** true while the pointer or focus is on the toast. */
  onPause?: (paused: boolean) => void;
}) {
  const action = toastAction(toast);
  const failed = toast?.extra === "failed";
  return (
    // data-toast-region: E2E finds it by this; its role and (empty) text
    // alone don't tell it from a form's own status line.
    <div
      role="status"
      aria-live="polite"
      data-toast-region=""
      className="pointer-events-none fixed right-[max(0.75rem,var(--edge-right))] left-[max(0.75rem,var(--edge-left))] bottom-[var(--toast-bottom,var(--bottom-gap))] z-50 flex justify-center md:bottom-6 md:not-in-[dialog]:left-[calc(--spacing(63)+var(--edge-left))] lg:not-in-[dialog]:left-[calc(--spacing(73)+var(--edge-left))]"
    >
      {toast && (
        <div
          key={toast.id}
          onPointerEnter={() => onPause(true)}
          onPointerLeave={() => onPause(false)}
          onFocus={() => onPause(true)}
          onBlur={() => onPause(false)}
          className="pointer-events-auto flex items-center gap-3 rounded-card border border-border bg-toast py-1 pr-1 pl-4 text-sm text-ink shadow-modal motion-safe:animate-toast-in max-sm:w-full sm:max-w-md"
        >
          <span className={failed ? "text-danger" : "text-owed"}>
            {failed ? <CrossCircleIcon /> : <CheckCircleIcon />}
          </span>
          <span className="min-w-0 flex-1 py-2 font-medium break-words">
            {toast.message}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {action && (
              // Looks 36px tall; the before: layer makes it 44px to tap.
              <button
                type="button"
                aria-label={action.ariaLabel}
                onClick={onAction}
                className="relative min-h-9 min-w-11 rounded-full bg-button px-3.5 font-medium text-ink before:absolute before:inset-x-0 before:-inset-y-1 hover:bg-button-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus forced-colors:border"
              >
                {action.label}
              </button>
            )}
            <Button
              variant="quiet"
              size="icon"
              aria-label="Dismiss"
              title="Dismiss"
              onClick={onDismiss}
            >
              <CloseIcon />
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}
