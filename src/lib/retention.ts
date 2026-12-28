/**
 * How long a deleted thing can be restored. A delete keeps a copy; after
 * DELETED_KEEP_DAYS the copy can no longer be restored and is removed for
 * good the next time a delete, a restore or a group page runs the purge (no
 * timer). One rule for the services and the UI.
 */

export const DELETED_KEEP_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_MS = DELETED_KEEP_DAYS * DAY_MS;

/** The first moment a copy deleted at `deletedAt` can no longer be restored. */
export function restoreUntil(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + KEEP_MS);
}

export function canRestore(deletedAt: Date, now: Date): boolean {
  return now.getTime() < restoreUntil(deletedAt).getTime();
}

/** A copy deleted at or before this moment can no longer be restored. */
export function purgeCutoff(now: Date): Date {
  return new Date(now.getTime() - KEEP_MS);
}

/**
 * Days a backup made by `npm run db:backup` is kept: the next backup after
 * that removes it (README › Hosting). The About page says this number.
 */
export const BACKUP_KEEP_DAYS = 30;
