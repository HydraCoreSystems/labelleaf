import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { clampOffset, type Offsets, type TemplateId } from "../core/templates";
import {
  addCuttingRun,
  addEntry,
  duplicateEntry,
  moveEntry,
  removeEntry,
  updateEntry,
  type CuttingRunInput,
  type QueueEntry,
} from "../queue/queue";
import { createSaver, defaultState, loadStateChecked, type LoadStatus, type PersistedState } from "../storage/storage";
import { isoDay, recordRun } from "../queue/mothers";
import { removeProfile, saveProfile, useProfile, withActiveProfile } from "../storage/profiles";

interface Api {
  /** True once the saved state has been read. Nothing shows the queue before this. */
  ready: boolean;
  /** How the saved state read. Anything but missing and ok means the grower is told. */
  loadStatus: LoadStatus;
  /** Entries that could not be kept when the state was read. */
  dropped: number;
  /** True once saving has failed. It is raised once, not on every later save. */
  saveFailed: boolean;
  state: PersistedState;
  add: (entry: QueueEntry) => void;
  update: (id: string, patch: Partial<Omit<QueueEntry, "id">>) => void;
  remove: (id: string) => void;
  move: (id: string, toIndex: number) => void;
  addRun: (input: CuttingRunInput) => void; // throws a plain message on bad input
  replaceAll: (next: PersistedState) => void;
  saveProfile: (name: string) => void;
  useProfile: (name: string) => void;
  removeProfile: (name: string) => void;
  duplicate: (id: string) => void;
  clearQueue: () => void;
  setTemplate: (id: TemplateId) => void;
  setUsualGenus: (genus: string) => void;
  setOffsets: (id: TemplateId, offsets: Offsets) => void;
  clearOffsets: (id: TemplateId) => void;
}

const Ctx = createContext<Api | null>(null);

/** Everything LabelLeaf remembers, loaded at start and saved on every change. */
export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(defaultState());
  const [ready, setReady] = useState(false);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("missing");
  const [dropped, setDropped] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  // Saving stays off when it could replace saved work that was never read.
  const canSave = useRef(true);
  const [saver] = useState(() => createSaver(AsyncStorage, { canSave: () => canSave.current, onFail: () => setSaveFailed(true) }));
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    let live = true;
    loadStateChecked(AsyncStorage).then((r) => {
      if (!live) return;
      canSave.current = r.canSave;
      setLoadStatus(r.status);
      setDropped(r.dropped);
      setState(r.state);
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    void saver(state);
  }, [ready, state, saver]);

  const patch = useCallback((fn: (s: PersistedState) => PersistedState) => setState((s) => fn(s)), []);

  const api = useMemo<Api>(
    () => ({
      ready,
      loadStatus,
      dropped,
      saveFailed,
      state,
      add: (entry) => patch((s) => ({ ...s, queue: addEntry(s.queue, entry) })),
      update: (id, p) => patch((s) => ({ ...s, queue: updateEntry(s.queue, id, p) })),
      duplicate: (id) => patch((s) => ({ ...s, queue: duplicateEntry(s.queue, id) })),
      remove: (id) => patch((s) => ({ ...s, queue: removeEntry(s.queue, id) })),
      move: (id, toIndex) => patch((s) => ({ ...s, queue: moveEntry(s.queue, id, toIndex) })),
      addRun: (input) => {
        // Run against the latest queue first so a bad input throws here, to the screen.
        const now = Date.now();
        const cur = latest.current;
        const parent = cur.queue.find((e) => e.id === input.parentId);
        if (!parent) throw new Error("Plant not found");
        // Dry run first, so a bad input throws before anything is recorded.
        const dry = addCuttingRun(cur.queue, input);
        const marks = dry.filter((e) => e.parentId === parent.id && e.mark && !cur.queue.some((q) => q.id === e.id)).map((e) => e.mark as string);
        const { mothers, code } = recordRun(cur.mothers, parent, marks, now);
        const next = addCuttingRun(cur.queue, { ...input, motherCode: code, madeOn: isoDay(now) });
        patch((s) => ({ ...s, queue: next, mothers }));
      },
      replaceAll: (next) => setState(next),
      clearQueue: () => patch((s) => ({ ...s, queue: [] })),
      setTemplate: (id) => patch((s) => ({ ...s, settings: { ...s.settings, templateId: id } })),
      setUsualGenus: (genus) => patch((s) => ({ ...s, settings: { ...s.settings, usualGenus: genus } })),
      setOffsets: (id, o) =>
        patch((s) => withActiveProfile({ ...s, offsets: { ...s.offsets, [id]: { xIn: clampOffset(o.xIn), yIn: clampOffset(o.yIn) } } })),
      saveProfile: (name) => patch((s) => saveProfile(s, name)),
      useProfile: (name) => patch((s) => useProfile(s, name)),
      removeProfile: (name) => patch((s) => removeProfile(s, name)),
      clearOffsets: (id) =>
        patch((s) => {
          const offsets = { ...s.offsets };
          delete offsets[id];
          return withActiveProfile({ ...s, offsets });
        }),
    }),
    [ready, loadStatus, dropped, saveFailed, state, patch]
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useApp(): Api {
  const v = useContext(Ctx);
  if (!v) throw new Error("AppStateProvider is missing");
  return v;
}
