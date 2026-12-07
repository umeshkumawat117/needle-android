export type RepeatMode = "off" | "all" | "one";
export type SortKey = "recent" | "title" | "artist";

export type TrackRecord = {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  duration: number;
  addedAt: number;
  favorite: boolean;
  demo: boolean;
  hasCover: boolean;
};

export type Settings = {
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  seeded: boolean;
  lastId: string | null;
  lastTime: number;
  sort: SortKey;
  lovedOnly: boolean;
};

export const defaultSettings: Settings = {
  volume: 0.9,
  muted: false,
  shuffle: false,
  repeat: "off",
  seeded: false,
  lastId: null,
  lastTime: 0,
  sort: "recent",
  lovedOnly: false,
};

export type ParsedTags = {
  title?: string;
  artist?: string;
  album?: string;
  year?: string;
  cover: Blob | null;
};
