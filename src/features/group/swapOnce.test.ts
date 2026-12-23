import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { maySwap, SWAP_AFTER_MS, swapOnce } from "./swapOnce";

describe("maySwap", () => {
  const seen = { ratio: 0.5, tabVisible: true, reducedMotion: false };

  it("is true with half the block in view, in the open tab", () => {
    expect(maySwap(seen)).toBe(true);
    expect(maySwap({ ...seen, ratio: 1 })).toBe(true);
  });

  it.each([
    ["less than half in view", { ratio: 0.49 }],
    ["in a hidden tab", { tabVisible: false }],
    ["with reduced motion", { reducedMotion: true }],
  ])("is false %s", (_, change) => {
    expect(maySwap({ ...seen, ...change })).toBe(false);
  });
});

describe("swapOnce", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const start = () => {
    const swap = vi.fn();
    return { swap, once: swapOnce(swap) };
  };

  it("swaps after 6 seconds in view, not before", () => {
    const { swap, once } = start();
    once.watch(true);
    vi.advanceTimersByTime(SWAP_AFTER_MS - 1);
    expect(swap).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(SWAP_AFTER_MS).toBe(6000);
    expect(swap).toHaveBeenCalledTimes(1);
  });

  it("never swaps a second time, also when seen again", () => {
    const { swap, once } = start();
    once.watch(true);
    vi.advanceTimersByTime(SWAP_AFTER_MS);
    once.watch(false);
    once.watch(true);
    vi.advanceTimersByTime(10 * SWAP_AFTER_MS);
    expect(swap).toHaveBeenCalledTimes(1);
  });

  it("starts the 6 seconds again after it was out of view", () => {
    const { swap, once } = start();
    once.watch(true);
    vi.advanceTimersByTime(SWAP_AFTER_MS - 1);
    once.watch(false);
    vi.advanceTimersByTime(10 * SWAP_AFTER_MS);
    expect(swap).not.toHaveBeenCalled();
    once.watch(true);
    vi.advanceTimersByTime(SWAP_AFTER_MS - 1);
    expect(swap).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(swap).toHaveBeenCalledTimes(1);
  });

  it("keeps one timer when told twice that it is in view", () => {
    const { swap, once } = start();
    once.watch(true);
    once.watch(true);
    once.watch(false);
    vi.advanceTimersByTime(10 * SWAP_AFTER_MS);
    expect(swap).not.toHaveBeenCalled();
  });

  it("never swaps once stopped, also when seen again", () => {
    const { swap, once } = start();
    once.watch(true);
    once.stop();
    vi.advanceTimersByTime(10 * SWAP_AFTER_MS);
    once.watch(true);
    vi.advanceTimersByTime(10 * SWAP_AFTER_MS);
    expect(swap).not.toHaveBeenCalled();
  });
});
