import { KEY_BINDINGS_STORAGE } from './keyboard';
import { NEW_SONGS_STORAGE } from './new-songs';
import { PENDING_PLAYS_STORAGE } from './play-batch';
import { PREFERENCES_STORAGE } from './preferences';
import { PROGRESS_STORAGE } from './progress';
import { PLATFORM_STORAGE } from './platforms';

export const SAVED_STORAGE = 'ocarina.saved.v1';

/** Every key the app writes to browser storage; "Clear local data" removes exactly these. */
export const LOCAL_DATA_KEYS = [SAVED_STORAGE, PROGRESS_STORAGE, KEY_BINDINGS_STORAGE, PREFERENCES_STORAGE, PLATFORM_STORAGE, PENDING_PLAYS_STORAGE, NEW_SONGS_STORAGE] as const;

/**
 * Keys an earlier version wrote and nothing reads any more (the donation system, removed on 16 Dec 2026): the
 * supporter state in local storage and the session's support meter in session storage.
 */
const RETIRED_LOCAL_KEYS = ['ocarina.supporter.v1'] as const;
const RETIRED_SESSION_KEYS = ['ocarina.support-session.v1'] as const;

type Removable = Pick<Storage, 'removeItem'>;

/** Drops what earlier versions left in this browser, on every start: data the app no longer uses does not stay stored. Blocked storage has nothing to drop. */
export function dropRetiredData(local: () => Removable | undefined, session: () => Removable | undefined): void {
  for (const [storage, keys] of [[local, RETIRED_LOCAL_KEYS], [session, RETIRED_SESSION_KEYS]] as const) {
    try { for (const key of keys) storage()?.removeItem(key); } catch { /* Storage is blocked. */ }
  }
}

const EXPORT_APP = 'ocarina-hero';

export function savedExport(ids: readonly string[]): string {
  return JSON.stringify({ app: EXPORT_APP, version: 1, saved: ids }, null, 2);
}

/** Song ids from an export file, limited to songs this catalogue knows; throws on a file that is not an export. */
export function parseSavedExport(text: string, knownIds: ReadonlySet<string>): string[] {
  const value: unknown = JSON.parse(text);
  if (typeof value !== 'object' || value === null || (value as { app?: unknown }).app !== EXPORT_APP) throw new Error('Not an Ocarina Hero export');
  const saved = (value as { saved?: unknown }).saved;
  if (!Array.isArray(saved)) throw new Error('Not an Ocarina Hero export');
  return [...new Set(saved.filter((id): id is string => typeof id === 'string' && knownIds.has(id)))];
}
