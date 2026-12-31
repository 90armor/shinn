import {
  announceRecentGroupsChange,
  parseRecentGroups,
  readRecentGroupsRaw,
  RECENT_GROUPS_MAX,
  updateRecentGroups,
  withUpdatedAt,
  type RecentGroup,
  type RecentGroupsStorage,
} from "@/features/group/recentGroups";
import {
  parseAccountAnswer,
  parseAccountStatus,
  readAccountRaw,
  writeAccountStatus,
  type AccountAnswer,
} from "./accountStatus";

export type AccountSyncPort = {
  getStorage: () => RecentGroupsStorage;
  /** Where the lists on the page hear of a change. */
  target: () => EventTarget;
  /** /api/account's answer; throws when there is none. */
  load: () => Promise<unknown>;
  /** Puts these on the account's list; its whole list after, or null. */
  addGroups: (
    groups: Pick<RecentGroup, "id" | "me">[],
  ) => Promise<RecentGroup[] | null>;
  /** Saves a changed "Who are you?" answer; false when it was not saved. */
  saveMe: (groupId: string, me: string | null | undefined) => Promise<boolean>;
};

/** "failed": no answer, or the groups were not all saved. */
export type SyncOutcome = "signed-in" | "signed-out" | "failed";

const byId = (list: readonly RecentGroup[]) =>
  new Map(list.map((group) => [group.id, group]));

/**
 * Keeps this device's groups list and the signed-in person's account the same
 * (docs/decisions/accounts.md › The device's list is the working copy). The
 * pages go on reading and changing only the device's list; this sends what is
 * new in it to the account and brings in what other devices added. Nothing is
 * ever taken off the device's list here, except on signing out.
 */
export function createAccountSync(port: AccountSyncPort) {
  /**
   * The account's list as last seen, less what left this device's list since;
   * null while nobody is known to be signed in. An answer that differs from it
   * was changed on this device, so it goes to the account; else the account's
   * answer is the newer one.
   */
  let known: Map<string, RecentGroup> | null = null;
  /** Whose list that is. */
  let owner: string | null = null;
  /** Sent, but the server has no such group (deleted): not sent again until the next check. */
  const refused = new Set<string>();
  /**
   * The device's list when an answer was first asked for: until one comes, it
   * shows what was changed on the page meanwhile.
   */
  let before: Map<string, RecentGroup> | null = null;
  /** One at a time, so an older answer never lands on a newer one. */
  let queue: Promise<unknown> = Promise.resolve();

  /** undefined: not known (storage is blocked, or nobody asked yet). */
  const person = () => {
    const status = parseAccountStatus(readAccountRaw(port.getStorage));
    return status && JSON.stringify(status.account);
  };
  /**
   * The person signed out, in this tab or another, or someone else signed in
   * there: what was on its way for them is dropped.
   */
  const hasLeft = () => {
    const now = person();
    return now !== undefined && now !== owner;
  };

  const device = () => parseRecentGroups(readRecentGroupsRaw(port.getStorage));
  const inTurn = <T>(run: () => Promise<T>): Promise<T> => {
    const turn = queue.then(run);
    queue = turn.catch(() => {});
    return turn;
  };

  /** Runs `write`, then tells the page if what is stored is another. */
  function store(write: () => void) {
    const raw = () =>
      `${readAccountRaw(port.getStorage)} ${readRecentGroupsRaw(port.getStorage)}`;
    const before = raw();
    write();
    if (raw() !== before) announceRecentGroupsChange(port.target());
  }

  const isNew = (group: RecentGroup) => {
    const old = known?.get(group.id);
    return old ? old.me !== group.me : !refused.has(group.id);
  };

  /**
   * Sends what is new here and, when the server said what the account's list is
   * now, puts both lists together on the device. `fresh`: its answer just now,
   * and the device's list as it was when asked.
   */
  async function merge(fresh?: {
    groups: readonly RecentGroup[];
    asked: Map<string, RecentGroup>;
  }): Promise<SyncOutcome> {
    const seen = device();
    let account = fresh ? byId(fresh.groups) : new Map(known);
    let isFresh = fresh !== undefined;
    /** Answered on this page: since the last look, or while the first one was on its way. */
    const isChanged = ({ id, me }: RecentGroup) =>
      known
        ? known.has(id) && known.get(id)?.me !== me
        : fresh !== undefined && fresh.asked.get(id)?.me !== me;

    const unsaved = new Set<string>();
    for (const group of seen) {
      const { id, me } = group;
      const kept = account.get(id);
      if (!kept || kept.me === me || !isChanged(group)) continue;
      const saved = await port.saveMe(id, me).catch(() => false);
      if (hasLeft()) return "signed-out";
      if (saved) account.set(id, { ...kept, me });
      else unsaved.add(id);
    }

    let added: RecentGroup[] | null = [];
    const isMissing = ({ id, me }: RecentGroup) => {
      const kept = account.get(id);
      if (!kept) return !refused.has(id);
      return me !== undefined && kept.me === undefined && !known?.has(id);
    };
    if (seen.some(isMissing)) {
      // The whole list, not only the new: its order is the one opened last
      // first, which decides what an account that is full forgets.
      added = await port
        .addGroups(seen.map(({ id, me }) => ({ id, me })))
        .catch(() => null);
      if (hasLeft()) return "signed-out";
      if (added) {
        account = byId(added);
        isFresh = true;
        for (const { id } of seen) if (!account.has(id)) refused.add(id);
      }
    }

    known = account;
    if (!isFresh) return added ? "signed-in" : "failed";

    const seenBy = byId(seen);
    store(() =>
      updateRecentGroups(port.getStorage, (current) => {
        const here = byId(current);
        const together = current.map((group) => {
          const kept = account.get(group.id);
          if (!kept) return group;
          const changedHere =
            unsaved.has(group.id) || seenBy.get(group.id)?.me !== group.me;
          const me = changedHere ? group.me : kept.me;
          // Renamed here since: the answer is older.
          const { name } = (fresh?.asked ?? seenBy).get(group.id) ?? group;
          return {
            ...group,
            name: name === group.name ? kept.name : group.name,
            me,
          };
        });
        for (const [id, group] of account) {
          // Not here any more: it was deleted during the request.
          const wasHere = seenBy.has(id) || fresh?.asked.has(id);
          if (!here.has(id) && !wasHere) together.push(group);
        }
        const times = [...account.values()].flatMap(({ id, updatedAt }) =>
          updatedAt === undefined ? [] : [[id, updatedAt] as const],
        );
        return withUpdatedAt(together, Object.fromEntries(times)).slice(
          0,
          RECENT_GROUPS_MAX,
        );
      }),
    );
    return added ? "signed-in" : "failed";
  }

  return {
    /** Asks who is signed in and, if someone is, brings both lists together. */
    check: () =>
      inTurn(async (): Promise<SyncOutcome> => {
        const asked = (before ??= byId(device()));
        const whoBefore = person();
        let answer: AccountAnswer;
        try {
          answer = parseAccountAnswer(await port.load());
        } catch {
          return "failed"; // Offline or a server error: all stays as it was.
        }
        const now = JSON.stringify(answer.account);
        const stored = person();
        // Someone signed out or in meanwhile, here or in another tab: the
        // answer is older. That tab, or the next check, has the newer one.
        if (stored !== undefined && stored !== whoBefore && stored !== now) {
          return stored === "null" ? "signed-out" : "failed";
        }
        before = null;
        store(() => writeAccountStatus(port.getStorage, answer));
        if (now !== owner) known = null;
        owner = now;
        if (!answer.account) return "signed-out";
        refused.clear();
        return merge({ groups: answer.groups, asked });
      }),

    /** The device's list changed: sends a new group or answer, if any. */
    changed: () =>
      inTurn(async () => {
        if (!known) return;
        if (hasLeft()) {
          known = null;
          return;
        }
        const list = device();
        // Off the list (deleted, or cleared): opened again, it is a new one.
        const here = byId(list);
        for (const id of known.keys()) if (!here.has(id)) known.delete(id);
        if (list.some(isNew)) await merge();
      }),

    /** Signed out (the list goes off this device) or the account is deleted. */
    leave({ clearList }: { clearList: boolean }): void {
      known = null;
      store(() => {
        writeAccountStatus(port.getStorage, { enabled: true, account: null });
        if (clearList) updateRecentGroups(port.getStorage, () => []);
      });
    },
  };
}
