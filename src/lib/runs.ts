/**
 * Runs of neighbouring items that share a key, in the given order:
 * `[key, items][]`. A key that comes back after another starts a new run.
 * For lists already sorted by the key, such as rows under date headings.
 */
export function groupRuns<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
): [string, T[]][] {
  const runs: [string, T[]][] = [];
  for (const item of items) {
    const key = keyOf(item);
    const last = runs.at(-1);
    if (last && last[0] === key) last[1].push(item);
    else runs.push([key, [item]]);
  }
  return runs;
}
