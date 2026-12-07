import { toast } from "sonner";
import { MediaSession } from "@capgo/capacitor-media-session";
import { create } from "zustand";
import { openLibrary, type LibraryDb } from "@/lib/player/db";
import { createDemoTracks } from "@/lib/player/demo";
import { getEngine, type Engine } from "@/lib/player/engine";
import { clamp } from "@/lib/player/format";
import { isAudioFile, parseFile, resolveTrackMeta } from "@/lib/player/tags";
import {
  defaultSettings,
  type RepeatMode,
  type Settings,
  type SortKey,
  type TrackRecord,
} from "@/lib/player/types";

export const coverCache = new Map<string, string>();

type ImportProgress = { done: number; total: number; label: string };

type PlayerState = {
  status: "boot" | "tuning" | "ready";
  tracks: TrackRecord[];
  currentId: string | null;
  playing: boolean;
  time: number;
  duration: number;
  scrubbing: boolean;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  sort: SortKey;
  lovedOnly: boolean;
  query: string;
  seeded: boolean;
  loadingId: string | null;
  importing: ImportProgress | null;
  sleepUntil: number | null;
  history: string[];
  boot: () => Promise<void>;
  addFiles: (list: FileList | File[]) => Promise<void>;
  play: (id: string) => Promise<void>;
  toggle: () => Promise<void>;
  resume: () => Promise<void>;
  pause: () => void;
  next: (fromEnded?: boolean) => Promise<void>;
  prev: () => Promise<void>;
  handleEnded: () => Promise<void>;
  previewTime: (time: number) => void;
  setScrubbing: (scrubbing: boolean) => void;
  commitSeek: (time: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleFavorite: (id: string) => void;
  remove: (id: string) => Promise<void>;
  removeDemos: () => Promise<void>;
  restoreDemos: () => Promise<void>;
  clearAll: () => Promise<void>;
  setQuery: (query: string) => void;
  setSort: (sort: SortKey) => void;
  setLovedOnly: (lovedOnly: boolean) => void;
  setSleep: (minutes: number | null) => void;
  maybeUpdateDuration: (id: string, duration: number) => void;
};

let db: LibraryDb | null = null;
let engine: Engine | null = null;
let booted: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let lastPosWrite = 0;
let sessionBound = false;

function needDb(): LibraryDb {
  if (!db) throw new Error("Library is not open");
  return db;
}

export function libraryDb(): LibraryDb | null {
  return db;
}

export function queueOf(state: Pick<PlayerState, "tracks" | "sort" | "query" | "lovedOnly">): TrackRecord[] {
  let list = [...state.tracks];
  if (state.sort === "recent") list.sort((a, b) => b.addedAt - a.addedAt || a.title.localeCompare(b.title));
  else if (state.sort === "title") list.sort((a, b) => a.title.localeCompare(b.title));
  else list.sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
  if (state.lovedOnly) list = list.filter((track) => track.favorite);
  const q = state.query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((track) =>
    `${track.title} ${track.artist} ${track.album}`.toLowerCase().includes(q),
  );
}

export function upcomingOf(
  state: Pick<PlayerState, "tracks" | "sort" | "query" | "lovedOnly" | "shuffle" | "currentId" | "repeat">,
  limit = 3,
): TrackRecord[] {
  if (state.shuffle) return [];
  const list = queueOf(state);
  const idx = list.findIndex((track) => track.id === state.currentId);
  if (idx < 0) return list.slice(0, limit);
  const rest = list.slice(idx + 1);
  if (state.repeat === "all") return [...rest, ...list.slice(0, idx)].slice(0, limit);
  return rest.slice(0, limit);
}

function snapshot(): Settings {
  const s = usePlayer.getState();
  return {
    volume: s.volume,
    muted: s.muted,
    shuffle: s.shuffle,
    repeat: s.repeat,
    seeded: s.seeded,
    lastId: s.currentId,
    lastTime: s.time,
    sort: s.sort,
    lovedOnly: s.lovedOnly,
  };
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!db) return;
    void db.putSettings(snapshot());
  }, 350);
}

function publishSession(track: TrackRecord | undefined, playing: boolean) {
  if (!track) {
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = "none";
    }
    void MediaSession.setPlaybackState({ playbackState: "none" }).catch(() => {});
    return;
  }
  const art = coverCache.get(track.id);
  if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album,
      artwork: art ? [{ src: art, sizes: "512x512" }] : [],
    });
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }
  void MediaSession.setMetadata({
    title: track.title,
    artist: track.artist,
    album: track.album,
    artwork: art ? [{ src: art, sizes: "512x512", type: "image/jpeg" }] : [],
  }).then(() => MediaSession.setPlaybackState({
    playbackState: playing ? "playing" : "paused",
  })).catch(() => {});
}

function bindSession() {
  if (sessionBound) return;
  sessionBound = true;
  const state = () => usePlayer.getState();
  void MediaSession.setActionHandler({ action: "play" }, () => void state().resume()).catch(() => {});
  void MediaSession.setActionHandler({ action: "pause" }, () => state().pause()).catch(() => {});
  void MediaSession.setActionHandler({ action: "previoustrack" }, () => void state().prev()).catch(() => {});
  void MediaSession.setActionHandler({ action: "nexttrack" }, () => void state().next()).catch(() => {});
  void MediaSession.setActionHandler({ action: "seekto" }, (details: { seekTime?: number | null }) => {
    if (details.seekTime != null) state().commitSeek(details.seekTime);
  }).catch(() => {});
  void MediaSession.setActionHandler({ action: "seekbackward" }, () => state().commitSeek(state().time - 10)).catch(() => {});
  void MediaSession.setActionHandler({ action: "seekforward" }, () => state().commitSeek(state().time + 10)).catch(() => {});
  void MediaSession.setActionHandler({ action: "stop" }, () => state().pause()).catch(() => {});
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  const safe = (action: MediaSessionAction, fn: MediaSessionActionHandler) => {
    try { navigator.mediaSession.setActionHandler(action, fn); } catch {}
  };
  safe("play", () => void state().resume());
  safe("pause", () => state().pause());
  safe("previoustrack", () => void state().prev());
  safe("nexttrack", () => void state().next());
  safe("seekto", (details) => {
    if (details.seekTime != null) state().commitSeek(details.seekTime);
  });
}

function attachEngine(): Engine {
  if (!engine) {
    engine = getEngine({
      onTime: (time, duration) => {
        const s = usePlayer.getState();
        if (!s.scrubbing) usePlayer.setState({ time, duration: duration || s.duration });
        else if (duration) usePlayer.setState({ duration });
        if (s.currentId && duration) s.maybeUpdateDuration(s.currentId, duration);
        const now = Date.now();
        if (now - lastPosWrite > 5000) {
          lastPosWrite = now;
          scheduleSave();
          if (duration > 0) {
            void MediaSession.setPositionState({ duration, playbackRate: 1, position: Math.min(time, duration) }).catch(() => {});
          }
          if (duration > 0 && typeof navigator !== "undefined" && "mediaSession" in navigator) {
            try {
              navigator.mediaSession.setPositionState({
                duration,
                playbackRate: 1,
                position: Math.min(time, duration),
              });
            } catch {
              /* ignore invalid position */
            }
          }
        }
      },
      onEnded: () => void usePlayer.getState().handleEnded(),
      onState: (playing) => {
        usePlayer.setState({ playing });
        void MediaSession.setPlaybackState({ playbackState: playing ? "playing" : "paused" }).catch(() => {});
        if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
          navigator.mediaSession.playbackState = playing ? "playing" : "paused";
        }
      },
      onError: () => {
        if (usePlayer.getState().loadingId) return;
        usePlayer.setState({ playing: false });
        toast.error("This track couldn't play.");
      },
    });
    engine.mount();
    bindSession();
  }
  return engine;
}

async function fingerprint(file: Blob, name: string): Promise<string> {
  try {
    const buf = await file.slice(0, 65536).arrayBuffer();
    const hash = await crypto.subtle.digest("SHA-1", buf);
    const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex}:${file.size}`;
  } catch {
    return `${name}:${file.size}`;
  }
}

async function readDuration(blob: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement("audio");
    const url = URL.createObjectURL(blob);
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      audio.src = "";
      if (value == null) reject(new Error("unreadable"));
      else resolve(value);
    };
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const d = audio.duration;
      done(Number.isFinite(d) ? d : 0);
    };
    audio.onerror = () => done(null);
    audio.src = url;
  });
}

export const usePlayer = create<PlayerState>((set, get) => ({
  status: "boot",
  tracks: [],
  currentId: null,
  playing: false,
  time: 0,
  duration: 0,
  scrubbing: false,
  volume: defaultSettings.volume,
  muted: false,
  shuffle: false,
  repeat: "off",
  sort: "recent",
  lovedOnly: false,
  query: "",
  seeded: false,
  loadingId: null,
  importing: null,
  sleepUntil: null,
  history: [],

  boot: () => {
    if (!booted) booted = doBoot();
    return booted;
  },

  addFiles: async (list) => {
    const files = [...list];
    const audio = files.filter(isAudioFile);
    const skipped = files.length - audio.length;
    if (audio.length === 0) {
      toast.error(skipped ? "Those files aren't audio." : "Drop audio files to add them.");
      return;
    }
    const library = needDb();
    let added = 0;
    let failed = 0;
    let dupes = 0;
    let lastTitle = "1 track";
    for (let i = 0; i < audio.length; i++) {
      const file = audio[i];
      set({ importing: { done: i, total: audio.length, label: file.name } });
      try {
        const id = await fingerprint(file, file.name);
        if (get().tracks.some((track) => track.id === id)) {
          dupes++;
          continue;
        }
        const parsed = await parseFile(file);
        const meta = resolveTrackMeta(parsed, file.name);
        const duration = await readDuration(file);
        const track: TrackRecord = {
          id,
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          year: meta.year,
          duration,
          addedAt: Date.now(),
          favorite: false,
          demo: false,
          hasCover: Boolean(parsed.cover),
        };
        await library.putTrack(track, file, parsed.cover);
        set({ tracks: [track, ...get().tracks.filter((item) => item.id !== id)] });
        added++;
        lastTitle = track.title;
      } catch {
        failed++;
      }
    }
    set({ importing: null });
    if (added === 1) toast.success(`Added ${lastTitle}`);
    else if (added > 1) toast.success(`Added ${added} tracks`);
    if (dupes) toast(`${dupes} already in the library`);
    if (failed) toast.error(`${failed} ${failed === 1 ? "file" : "files"} couldn't be read`);
    if (!added && !dupes && !failed && skipped) toast.error("Those files aren't audio.");
  },

  play: async (id) => {
    const track = get().tracks.find((item) => item.id === id);
    if (!track) return;
    const eng = attachEngine();
    if (get().currentId === id && !get().loadingId) {
      try {
        if (!get().playing) await eng.play();
        publishSession(track, true);
      } catch {
        set({ playing: false });
        toast.error(`Couldn't play ${track.title}`);
      }
      return;
    }
    const blob = await needDb().getAudio(id);
    if (!blob) {
      toast.error("That file is missing from this browser.");
      return;
    }
    set({ currentId: id, loadingId: id, time: 0, duration: track.duration });
    try {
      const ok = await eng.load(blob, 0);
      if (!ok || get().currentId !== id) return;
      eng.setVolume(get().muted ? 0 : get().volume);
      await eng.play();
      publishSession(track, true);
      scheduleSave();
    } catch {
      if (get().currentId === id) {
        set({ playing: false });
        toast.error(`Couldn't play ${track.title}`);
      }
    } finally {
      if (get().loadingId === id) set({ loadingId: null });
    }
  },

  resume: async () => {
    const s = get();
    if (!s.currentId) {
      const first = queueOf(s)[0];
      if (first) await get().play(first.id);
      return;
    }
    const eng = attachEngine();
    eng.setVolume(s.muted ? 0 : s.volume);
    try {
      await eng.play();
      publishSession(
        s.tracks.find((track) => track.id === s.currentId),
        true,
      );
    } catch {
      set({ playing: false });
      toast.error("Playback couldn't start. Try pressing play again.");
    }
  },

  pause: () => {
    attachEngine().pause();
    scheduleSave();
  },

  toggle: async () => {
    if (get().playing) get().pause();
    else await get().resume();
  },

  next: async (fromEnded = false) => {
    const s = get();
    const list = queueOf(s);
    if (list.length === 0) return;
    if (list.length === 1) {
      if (fromEnded && s.repeat === "off") {
        get().pause();
        return;
      }
      attachEngine().seek(0);
      await attachEngine().play();
      return;
    }
    if (s.shuffle) {
      const pool = list.filter((track) => track.id !== s.currentId);
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (s.currentId) set({ history: [...s.history, s.currentId].slice(-40) });
      await get().play(pick.id);
      return;
    }
    const idx = list.findIndex((track) => track.id === s.currentId);
    if (idx >= 0 && idx < list.length - 1) {
      await get().play(list[idx + 1].id);
      return;
    }
    if (idx === -1) {
      await get().play(list[0].id);
      return;
    }
    if (s.repeat === "all") {
      await get().play(list[0].id);
      return;
    }
    if (fromEnded) get().pause();
  },

  prev: async () => {
    const s = get();
    if (s.time > 3) {
      get().commitSeek(0);
      return;
    }
    if (s.shuffle && s.history.length > 0) {
      const id = s.history[s.history.length - 1];
      set({ history: s.history.slice(0, -1) });
      if (get().tracks.some((track) => track.id === id)) {
        await get().play(id);
        return;
      }
    }
    const list = queueOf(s);
    const idx = list.findIndex((track) => track.id === s.currentId);
    if (idx > 0) await get().play(list[idx - 1].id);
    else if (s.repeat === "all" && list.length > 0) await get().play(list[list.length - 1].id);
    else get().commitSeek(0);
  },

  handleEnded: async () => {
    const s = get();
    if (s.repeat === "one" && s.currentId) {
      attachEngine().seek(0);
      await attachEngine().play();
      return;
    }
    await get().next(true);
  },

  previewTime: (time) => set({ time }),
  setScrubbing: (scrubbing) => set({ scrubbing }),
  commitSeek: (time) => {
    const duration = get().duration;
    const next = clamp(time, 0, duration || time);
    attachEngine().seek(next);
    set({ time: next, scrubbing: false });
    scheduleSave();
  },

  setVolume: (volume) => {
    const next = clamp(volume, 0, 1);
    set({ volume: next, muted: false });
    attachEngine().setVolume(next);
    scheduleSave();
  },

  toggleMute: () => {
    const muted = !get().muted;
    set({ muted });
    attachEngine().setVolume(muted ? 0 : get().volume);
    scheduleSave();
  },

  toggleShuffle: () => {
    set({ shuffle: !get().shuffle, history: [] });
    scheduleSave();
  },

  cycleRepeat: () => {
    const order: RepeatMode[] = ["off", "all", "one"];
    const idx = order.indexOf(get().repeat);
    set({ repeat: order[(idx + 1) % order.length] });
    scheduleSave();
  },

  toggleFavorite: (id) => {
    const tracks = get().tracks.map((track) =>
      track.id === id ? { ...track, favorite: !track.favorite } : track,
    );
    set({ tracks });
    const track = tracks.find((item) => item.id === id);
    if (track) void needDb().updateTrack(track);
  },

  remove: async (id) => {
    const track = get().tracks.find((item) => item.id === id);
    if (!track) return;
    const library = needDb();
    const audio = await library.getAudio(id);
    const cover = track.hasCover ? await library.getCover(id) : null;
    await library.deleteTrack(id);
    const cached = coverCache.get(id);
    if (cached) URL.revokeObjectURL(cached);
    coverCache.delete(id);
    const tracks = get().tracks.filter((item) => item.id !== id);
    const wasCurrent = get().currentId === id;
    set({
      tracks,
      history: get().history.filter((item) => item !== id),
      currentId: wasCurrent ? null : get().currentId,
      playing: wasCurrent ? false : get().playing,
      time: wasCurrent ? 0 : get().time,
      duration: wasCurrent ? 0 : get().duration,
    });
    if (wasCurrent) {
      attachEngine().pause();
      attachEngine().clear();
      publishSession(undefined, false);
    }
    scheduleSave();
    if (!audio) return;
    toast(`Removed ${track.title}`, {
      action: {
        label: "Undo",
        onClick: () => {
          void (async () => {
            await library.putTrack(track, audio, cover);
            if (get().tracks.some((item) => item.id === track.id)) return;
            set({ tracks: [...get().tracks, track] });
          })();
        },
      },
    });
  },

  removeDemos: async () => {
    const library = needDb();
    const ids = get().tracks.filter((track) => track.demo).map((track) => track.id);
    if (ids.length === 0) return;
    for (const id of ids) {
      await library.deleteTrack(id);
      const cached = coverCache.get(id);
      if (cached) URL.revokeObjectURL(cached);
      coverCache.delete(id);
    }
    const gone = new Set(ids);
    const currentId = get().currentId;
    const currentGone = currentId != null && gone.has(currentId);
    if (currentGone) {
      attachEngine().pause();
      attachEngine().clear();
      publishSession(undefined, false);
    }
    set({
      tracks: get().tracks.filter((track) => !track.demo),
      currentId: currentGone ? null : get().currentId,
      playing: currentGone ? false : get().playing,
      time: currentGone ? 0 : get().time,
      history: get().history.filter((id) => !gone.has(id)),
    });
    scheduleSave();
    toast("Room tones removed");
  },

  restoreDemos: async () => {
    const library = needDb();
    set({ status: "tuning" });
    const demos = await createDemoTracks();
    const existing = new Set(get().tracks.map((track) => track.id));
    const tracks = [...get().tracks];
    for (const demo of demos) {
      if (existing.has(demo.track.id)) continue;
      await library.putTrack(demo.track, demo.audio, null);
      tracks.push(demo.track);
    }
    set({ tracks, seeded: true, status: "ready" });
    scheduleSave();
    const first = demos[0];
    if (first && !get().currentId) await get().play(first.track.id);
  },

  clearAll: async () => {
    const library = needDb();
    for (const track of get().tracks) await library.deleteTrack(track.id);
    coverCache.forEach((url) => URL.revokeObjectURL(url));
    coverCache.clear();
    attachEngine().pause();
    attachEngine().clear();
    publishSession(undefined, false);
    set({
      tracks: [],
      currentId: null,
      playing: false,
      time: 0,
      duration: 0,
      history: [],
      seeded: true,
    });
    scheduleSave();
    toast("Library cleared");
  },

  setQuery: (query) => set({ query }),
  setSort: (sort) => {
    set({ sort });
    scheduleSave();
  },
  setLovedOnly: (lovedOnly) => {
    set({ lovedOnly });
    scheduleSave();
  },
  setSleep: (minutes) => {
    if (minutes == null) {
      set({ sleepUntil: null });
      return;
    }
    set({ sleepUntil: Date.now() + minutes * 60_000 });
    toast(`Sleep timer set for ${minutes} minutes`);
  },

  maybeUpdateDuration: (id, duration) => {
    const track = get().tracks.find((item) => item.id === id);
    if (!track || !Number.isFinite(duration) || duration <= 0) return;
    if (Math.abs(track.duration - duration) < 0.75) return;
    const tracks = get().tracks.map((item) => (item.id === id ? { ...item, duration } : item));
    set({ tracks });
    const next = tracks.find((item) => item.id === id);
    if (next) void needDb().updateTrack(next);
  },
}));

async function doBoot() {
  db = await openLibrary();
  const eng = attachEngine();
  let settings = await db.getSettings();
  let tracks = await db.getTracks();
  if (!settings.seeded && tracks.length === 0) {
    usePlayer.setState({ status: "tuning" });
    try {
      const demos = await createDemoTracks();
      for (const demo of demos) await db.putTrack(demo.track, demo.audio, null);
      tracks = await db.getTracks();
      settings = { ...settings, seeded: true };
      await db.putSettings(settings);
    } catch {
      toast.error("Couldn't prepare the room tones.");
    }
  }
  eng.setVolume(settings.muted ? 0 : settings.volume);
  let currentId = settings.lastId;
  let time = settings.lastTime;
  if (currentId && !tracks.some((track) => track.id === currentId)) currentId = null;
  const current = tracks.find((track) => track.id === currentId) ?? null;
  if (currentId) {
    const blob = await db.getAudio(currentId);
    if (blob) {
      try {
        const ok = await eng.load(blob, time);
        if (ok) publishSession(current ?? undefined, false);
      } catch {
        currentId = null;
        time = 0;
      }
    } else {
      currentId = null;
      time = 0;
    }
  }
  usePlayer.setState({
    status: "ready",
    tracks,
    seeded: settings.seeded || tracks.some((track) => track.demo),
    volume: settings.volume,
    muted: settings.muted,
    shuffle: settings.shuffle,
    repeat: settings.repeat,
    sort: settings.sort,
    lovedOnly: settings.lovedOnly,
    currentId,
    time: currentId ? time : 0,
    duration: current?.duration ?? 0,
    playing: false,
  });
}
