// Saving on the phone, and deciding what to do when a link with data is opened.
import { migrate, sameData, fingerprint, emptyState } from './model.js';

const KEY = 'imara.state';
const SEEN = 'imara.seen';
const SNAPS = 'imara.snapshots';
const MAX_SNAPS = 15;

export function makeStore(ls) {
  const read = (k, d) => {
    try { const v = ls.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; }
  };
  const write = (k, v) => ls.setItem(k, JSON.stringify(v));

  return {
    load() {
      const raw = read(KEY, null);
      return raw ? migrate(raw) : null;
    },
    save(state) {
      state.updatedAt = Date.now();
      write(KEY, state);
      this.markSeen(fingerprint(state));
      return state;
    },
    seen() { return read(SEEN, []); },
    markSeen(id) {
      const s = read(SEEN, []);
      if (!s.includes(id)) { s.push(id); write(SEEN, s.slice(-200)); }
    },
    snapshots() { return read(SNAPS, []); },
    /** Keeps a copy before anything big (a new month, opening other data). */
    snapshot(state, reason) {
      if (!state || !state.months?.length) return;
      const list = read(SNAPS, []);
      list.push({ at: Date.now(), reason, state });
      while (list.length > MAX_SNAPS) list.shift();
      try { write(SNAPS, list); } catch { list.splice(0, list.length - 3); try { write(SNAPS, list); } catch { /* full */ } }
    },
  };
}

/**
 * What to do with data from a link:
 *  'import' – the phone has nothing yet
 *  'ignore' – same as what's saved, or this exact link was opened before (never overwrite edits)
 *  'ask'    – different data: let the person choose, keeping theirs by default
 */
export function decideImport(local, incoming, seen = []) {
  if (!incoming || !incoming.months?.length) return 'ignore';
  if (!local || !local.months?.length) return 'import';
  if (sameData(migrate(structuredCloneSafe(local)), migrate(structuredCloneSafe(incoming)))) return 'ignore';
  if (seen.includes(fingerprint(incoming))) return 'ignore';
  return 'ask';
}

function structuredCloneSafe(x) { return JSON.parse(JSON.stringify(x)); }

export function payloadFor(state, kind) {
  return { app: 'imara', v: 1, kind, state };
}

export function stateFromPayload(p) {
  if (!p || p.app !== 'imara' || !p.state) return null;
  return migrate(p.state);
}

export { emptyState };
