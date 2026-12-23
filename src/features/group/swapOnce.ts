/** How long the first card stays in view before the swap. */
export const SWAP_AFTER_MS = 6000;

/** How much of the block must be in view for its time to count. */
export const SEEN_RATIO = 0.5;

/** Whether the time counts now: someone can see the block and allows motion. */
export function maySwap({
  ratio,
  tabVisible,
  reducedMotion,
}: {
  /** The part of the block that is in the window, 0 to 1. */
  ratio: number;
  tabVisible: boolean;
  reducedMotion: boolean;
}): boolean {
  return ratio >= SEEN_RATIO && tabVisible && !reducedMotion;
}

export type SwapOnce = {
  /** true: starts the full wait (again); false: cancels it for now. */
  watch: (seen: boolean) => void;
  /** Someone touched the block: never swap by itself any more. */
  stop: () => void;
};

/** Calls `swap` at most once, after SWAP_AFTER_MS in view with no stop(). */
export function swapOnce(swap: () => void): SwapOnce {
  let done = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    watch(seen) {
      clearTimeout(timer);
      if (!seen || done) return;
      timer = setTimeout(() => {
        done = true;
        swap();
      }, SWAP_AFTER_MS);
    },
    stop() {
      done = true;
      clearTimeout(timer);
    },
  };
}
