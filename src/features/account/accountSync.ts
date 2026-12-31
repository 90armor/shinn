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
   * The account's list as last seen, null while nobody is known to be signed
   * in. An answer that differs from it was changed on this device, so it goes
   * to the account; else the account's answer is the newer one.
   */
  let known: Map<string, RecentGroup> | null = null;
  /** Sent, but the server has no such group (deleted): not sent again until the next check. */
  const refused = new Set<string>();
  /** One at a time, so an older answer never lands on a newer one. */
  let queue: Promise<unknown> = Promise.resolve();
  /** Goes up on leaving the account: what was on its way is dropped. */
  let visit = 0;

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

  /** Sends what is new here, then puts both lists together on the device. */
  async function merge(groups: readonly RecentGroup[]): Promise<SyncOutcome> {
    const mine = visit;
    const seen = device();
    let account = byId(groups);

    const unsaved = new Set<string>();
    for (const { id, me } of seen) {
      const old = known?.get(id);
      const kept = account.get(id);
      if (!old || !kept || old.me === me || kept.me === me) continue;
      const saved = await port.saveMe(id, me).catch(() => false);
      if (mine !== visit) return "signed-out";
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
      if (mine !== visit) return "signed-out";
      if (added) {
        account = byId(added);
        for (const { id } of seen) if (!account.has(id)) refused.add(id);
      }
    }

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
          return { ...group, name: kept.name, me };
        });
        for (const [id, group] of account) {
          // Seen but not here any more: it was deleted during the request.
          if (!here.has(id) && !seenBy.has(id)) together.push(group);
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
    known = account;
    return added ? "signed-in" : "failed";
  }

  return {
    /** Asks who is signed in and, if someone is, brings both lists together. */
    check: () =>
      inTurn(async (): Promise<SyncOutcome> => {
        const mine = visit;
        let answer: AccountAnswer;
        try {
          answer = parseAccountAnswer(await port.load());
        } catch {
          return "failed"; // Offline or a server error: all stays as it was.
        }
        if (mine !== visit) return "signed-out";
        store(() => writeAccountStatus(port.getStorage, answer));
        if (!answer.account) {
          known = null;
          return "signed-out";
        }
        refused.clear();
        return merge(answer.groups);
      }),

    /** The device's list changed: sends a new group or answer, if any. */
    changed: () =>
      inTurn(async () => {
        if (known && device().some(isNew)) await merge([...known.values()]);
      }),

    /** Signed out (the list goes off this device) or the account is deleted. */
    leave({ clearList }: { clearList: boolean }): void {
      visit += 1;
      known = null;
      store(() => {
        writeAccountStatus(port.getStorage, { enabled: true, account: null });
        if (clearList) updateRecentGroups(port.getStorage, () => []);
      });
    },
  };
}
