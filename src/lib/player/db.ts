import { defaultSettings, type Settings, type TrackRecord } from "@/lib/player/types";

export interface LibraryDb {
  getTracks(): Promise<TrackRecord[]>;
  putTrack(track: TrackRecord, audio: Blob, cover: Blob | null): Promise<void>;
  updateTrack(track: TrackRecord): Promise<void>;
  deleteTrack(id: string): Promise<void>;
  getAudio(id: string): Promise<Blob | null>;
  getCover(id: string): Promise<Blob | null>;
  getSettings(): Promise<Settings>;
  putSettings(settings: Settings): Promise<void>;
}

const DB_NAME = "needle";
const DB_VERSION = 1;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
  });
}

let opening: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("tracks")) db.createObjectStore("tracks", { keyPath: "id" });
        if (!db.objectStoreNames.contains("audio")) db.createObjectStore("audio");
        if (!db.objectStoreNames.contains("covers")) db.createObjectStore("covers");
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        opening = null;
        reject(req.error);
      };
    });
  }
  return opening;
}

const idb: LibraryDb = {
  async getTracks() {
    const db = await database();
    const rows = await request(db.transaction("tracks", "readonly").objectStore("tracks").getAll());
    return rows as TrackRecord[];
  },
  async putTrack(track, audio, cover) {
    const db = await database();
    const tx = db.transaction(["tracks", "audio", "covers"], "readwrite");
    tx.objectStore("tracks").put(track);
    tx.objectStore("audio").put(audio, track.id);
    if (cover) tx.objectStore("covers").put(cover, track.id);
    else tx.objectStore("covers").delete(track.id);
    await txDone(tx);
  },
  async updateTrack(track) {
    const db = await database();
    const tx = db.transaction("tracks", "readwrite");
    tx.objectStore("tracks").put(track);
    await txDone(tx);
  },
  async deleteTrack(id) {
    const db = await database();
    const tx = db.transaction(["tracks", "audio", "covers"], "readwrite");
    tx.objectStore("tracks").delete(id);
    tx.objectStore("audio").delete(id);
    tx.objectStore("covers").delete(id);
    await txDone(tx);
  },
  async getAudio(id) {
    const db = await database();
    const blob = await request(db.transaction("audio", "readonly").objectStore("audio").get(id));
    return (blob as Blob | undefined) ?? null;
  },
  async getCover(id) {
    const db = await database();
    const blob = await request(db.transaction("covers", "readonly").objectStore("covers").get(id));
    return (blob as Blob | undefined) ?? null;
  },
  async getSettings() {
    const db = await database();
    const saved = await request(db.transaction("meta", "readonly").objectStore("meta").get("settings"));
    return { ...defaultSettings, ...(saved as Partial<Settings> | undefined) };
  },
  async putSettings(settings) {
    const db = await database();
    const tx = db.transaction("meta", "readwrite");
    tx.objectStore("meta").put(settings, "settings");
    await txDone(tx);
  },
};

function memoryLibrary(): LibraryDb {
  const tracks = new Map<string, TrackRecord>();
  const audio = new Map<string, Blob>();
  const covers = new Map<string, Blob>();
  let settings: Settings = { ...defaultSettings };
  return {
    async getTracks() {
      return [...tracks.values()];
    },
    async putTrack(track, blob, cover) {
      tracks.set(track.id, track);
      audio.set(track.id, blob);
      if (cover) covers.set(track.id, cover);
      else covers.delete(track.id);
    },
    async updateTrack(track) {
      tracks.set(track.id, track);
    },
    async deleteTrack(id) {
      tracks.delete(id);
      audio.delete(id);
      covers.delete(id);
    },
    async getAudio(id) {
      return audio.get(id) ?? null;
    },
    async getCover(id) {
      return covers.get(id) ?? null;
    },
    async getSettings() {
      return settings;
    },
    async putSettings(next) {
      settings = next;
    },
  };
}

export async function openLibrary(): Promise<LibraryDb> {
  if (typeof indexedDB === "undefined") return memoryLibrary();
  try {
    await database();
    return idb;
  } catch {
    return memoryLibrary();
  }
}
