import { useEffect, useRef, useState, type RefObject } from "react";
import type { World } from "@/sim/world";
import {
  BOOKMARK_MOMENTS,
  addBookmark,
  autoBookmarkDue,
  loadBookmarks,
  saveBookmarks,
  type Bookmark,
} from "@/ui/bookmarks";
import { MOMENT_LABEL, detectMoments, type MomentState } from "@/ui/moments";
import { ExposureLog, readRecords, type RecordRow } from "@/ui/records";
import { DropSound, loadSoundOn, saveSoundOn, type Cue } from "@/ui/sound";
import { safeStorage } from "@/ui/safe-storage";

/**
 * Observers of the drop: time bookmarks, records and sound. They read the world; only `restore` changes it,
 * through World.applyCapture on the person's request.
 */
export function useLivingDrop(opts: {
  worldRef: RefObject<World | null>;
  /** True while a lab run owns the drop: its states must not be mixed with the pond's. */
  isBusy: () => boolean;
  profileId: string | null;
  recordsOpen: boolean;
}) {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [autoMark, setAutoMark] = useState(true);
  const [note, setNote] = useState("");
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [soundOn, setSoundOn] = useState(false);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const listRef = useRef<Bookmark[]>([]);
  const autoRef = useRef(true);
  autoRef.current = autoMark;
  const momentRef = useRef<MomentState | null>(null);
  const logRef = useRef(new ExposureLog());
  const soundRef = useRef<DropSound | null>(null);

  function commit(next: Bookmark[]) {
    listRef.current = next;
    setBookmarks(next);
    void saveBookmarks(next).then((ok) => {
      if (!ok) setNote("Браузер не дал сохранить закладки: они доступны до закрытия страницы.");
    });
  }

  function mark(world: World, label: string, auto: boolean) {
    commit(
      addBookmark(listRef.current, {
        label,
        auto,
        time: world.time,
        alive: world.living(),
        volumeUl: world.geometry.volumeUl,
        profileId: optsRef.current.profileId,
        raw: JSON.stringify(world.capture()),
      }),
    );
  }

  const tickRef = useRef<() => void>(() => {});
  tickRef.current = () => {
    const world = optsRef.current.worldRef.current;
    if (!world) return;
    logRef.current.update(world);
    if (optsRef.current.recordsOpen) setRecords(readRecords(world, logRef.current));
    const { state, moments } = detectMoments(momentRef.current, {
      time: world.time,
      living: world.living(),
      pH: world.chemicals.pHMean(),
      volumeUl: world.geometry.volumeUl,
      journal: world.journal,
      events: world.events,
    });
    momentRef.current = state;
    if (moments.length === 0) return;
    soundRef.current?.play(moments);
    if (!autoRef.current || optsRef.current.isBusy()) return;
    const hit = moments.find((m) => BOOKMARK_MOMENTS.includes(m.kind));
    if (hit && autoBookmarkDue(listRef.current, world.time))
      mark(world, MOMENT_LABEL[hit.kind], true);
  };

  useEffect(() => {
    let live = true;
    void loadBookmarks().then((list) => {
      if (!live || list.length === 0) return;
      // marks made while the store was opening stay on top with fresh ids
      const early = listRef.current;
      const top = list.reduce((m, b) => Math.max(m, b.id), 0);
      const merged = [...early.map((b, i) => ({ ...b, id: top + early.length - i })), ...list];
      listRef.current = merged;
      setBookmarks(merged);
    });
    const sound = (soundRef.current = new DropSound());
    // the choice is remembered, but a browser lets sound start only after a gesture
    const wake = () => {
      if (loadSoundOn(safeStorage)) sound.setOn(true);
    };
    if (loadSoundOn(safeStorage)) {
      setSoundOn(true);
      window.addEventListener("pointerdown", wake, { once: true });
    }
    return () => {
      live = false;
      window.removeEventListener("pointerdown", wake);
      sound.dispose();
      soundRef.current = null;
    };
  }, []);

  useEffect(() => {
    const world = opts.worldRef.current;
    if (opts.recordsOpen && world) setRecords(readRecords(world, logRef.current));
  }, [opts.recordsOpen, opts.worldRef]);

  return {
    bookmarks,
    autoMark,
    setAutoMark,
    note,
    records,
    soundOn,
    /** Called by the host's poll. */
    tick: tickRef,
    save() {
      const world = optsRef.current.worldRef.current;
      if (!world || optsRef.current.isBusy()) return;
      mark(world, "Мой момент", false);
      setNote("Момент сохранён.");
    },
    remove(id: number) {
      commit(listRef.current.filter((b) => b.id !== id));
      setNote("");
    },
    /** Exact return. The clock keeps the person's present speed and starts paused, so the moment can be examined. */
    restore(id: number): Bookmark | null {
      const world = optsRef.current.worldRef.current;
      const b = listRef.current.find((x) => x.id === id);
      if (!world || !b || optsRef.current.isBusy()) return null;
      const { speed, performanceMode } = world;
      if (!world.applyCapture(b.raw)) {
        setNote("Эту закладку не удалось открыть.");
        return null;
      }
      world.setSpeed(speed);
      world.setPerformanceMode(performanceMode);
      world.paused = true;
      momentRef.current = null;
      logRef.current.clear();
      setNote(`Вернулись: ${b.label}. Капля на паузе.`);
      return b;
    },
    cue: (cue: Cue) => soundRef.current?.cue(cue),
    toggleSound() {
      const next = !soundOn;
      setSoundOn(next);
      saveSoundOn(safeStorage, next);
      soundRef.current?.setOn(next);
      if (next) window.setTimeout(() => soundRef.current?.cue("pop"), 180);
    },
  };
}
