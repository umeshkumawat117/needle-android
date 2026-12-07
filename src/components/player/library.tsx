import { Heart, Music2, Trash2 } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/player/format";
import { queueOf, usePlayer } from "@/lib/player/store";
import type { TrackRecord } from "@/lib/player/types";
import { useCover } from "@/components/player/use-cover";

const press = "transition-transform duration-150 ease-out active:not-disabled:scale-[0.96]";

function TrackRow({ track, current, playing }: { track: TrackRecord; current: boolean; playing: boolean }) {
  const cover = useCover(track.id, track.hasCover);
  const play = usePlayer((s) => s.play);
  const toggleFavorite = usePlayer((s) => s.toggleFavorite);
  const remove = usePlayer((s) => s.remove);
  const letter = (track.title.trim()[0] || "N").toUpperCase();

  return (
    <div
      className={cn(
        "group flex items-center gap-1 rounded-2xl pr-1",
        current ? "bg-fg/8" : "hover:bg-fg/5",
      )}
    >
      <button
        type="button"
        id={`track-${track.id}`}
        aria-current={current ? "true" : undefined}
        onClick={() => void play(track.id)}
        className="flex min-w-0 flex-1 items-center gap-3 py-2 pl-2 text-left"
      >
        <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-primary text-bg">
          {cover ? (
            <img src={cover} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="font-display text-lg">{letter}</span>
          )}
          {current && playing && (
            <span className="absolute inset-0 grid place-items-center bg-bg/55">
              <span className="eq" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </span>
          )}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-fg">{track.title}</span>
          <span className="block truncate text-xs text-muted">
            {track.artist}
            {track.album ? ` · ${track.album}` : ""}
            {" · "}
            <span className="tabular-nums">{formatTime(track.duration)}</span>
          </span>
        </span>
      </button>
      <button
        type="button"
        aria-label={track.favorite ? `Unlove ${track.title}` : `Love ${track.title}`}
        aria-pressed={track.favorite}
        onClick={() => toggleFavorite(track.id)}
        className={cn(
          press,
          "grid size-11 shrink-0 place-items-center rounded-full",
          track.favorite ? "text-primary" : "text-muted hover:text-fg",
        )}
      >
        <Heart className={cn("size-4", track.favorite && "fill-current")} />
      </button>
      <button
        type="button"
        aria-label={`Remove ${track.title}`}
        onClick={() => void remove(track.id)}
        className={cn(
          press,
          "grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-fg",
          "opacity-80 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100",
        )}
      >
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}

export function Library({ onAdd }: { onAdd: () => void }) {
  const status = usePlayer((s) => s.status);
  const tracks = usePlayer((s) => s.tracks);
  const sort = usePlayer((s) => s.sort);
  const lovedOnly = usePlayer((s) => s.lovedOnly);
  const query = usePlayer((s) => s.query);
  const currentId = usePlayer((s) => s.currentId);
  const playing = usePlayer((s) => s.playing);
  const setSort = usePlayer((s) => s.setSort);
  const setLovedOnly = usePlayer((s) => s.setLovedOnly);
  const restoreDemos = usePlayer((s) => s.restoreDemos);
  const removeDemos = usePlayer((s) => s.removeDemos);
  const clearAll = usePlayer((s) => s.clearAll);
  const importing = usePlayer((s) => s.importing);
  const visible = queueOf({ tracks, sort, query, lovedOnly });
  const hasDemos = tracks.some((track) => track.demo);
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <section aria-label="Library" className="flex min-h-0 min-w-0 flex-1 flex-col md:w-96 md:flex-none">
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
        <button
          type="button"
          aria-pressed={lovedOnly}
          onClick={() => setLovedOnly(!lovedOnly)}
          className={cn(
            press,
            "h-11 rounded-full px-4 text-sm",
            lovedOnly ? "bg-primary text-bg" : "bg-surface text-fg ring-1 ring-muted/25",
          )}
        >
          Loved
        </button>
        <label className="sr-only" htmlFor="sort">
          Sort
        </label>
        <select
          id="sort"
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          className="h-11 rounded-full bg-surface px-3 text-sm text-fg ring-1 ring-muted/25"
        >
          <option value="recent">Recent</option>
          <option value="title">Title</option>
          <option value="artist">Artist</option>
        </select>
        <p className="ml-auto text-xs tabular-nums text-muted">
          {status === "ready" ? `${visible.length} ${visible.length === 1 ? "track" : "tracks"}` : "Opening"}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {status !== "ready" && (
          <div className="px-3 py-6">
            <p className="font-display text-2xl">
              {status === "tuning" ? "Putting a few room tones on the table" : "Opening the room"}
            </p>
            <div className="mt-5 space-y-3">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="h-14 animate-pulse rounded-2xl bg-surface" />
              ))}
            </div>
          </div>
        )}
        {status === "ready" && tracks.length === 0 && (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <span className="grid size-16 place-items-center rounded-full bg-primary text-bg">
              <Music2 className="size-7" />
            </span>
            <h2 className="mt-5 font-display text-3xl">Drop a record on the table</h2>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-pretty text-muted">
              MP3, FLAC, WAV, OGG, and M4A stay in this browser. Nothing is uploaded.
            </p>
            <button
              type="button"
              onClick={onAdd}
              className={cn(press, "mt-6 h-11 rounded-full bg-primary px-5 text-sm font-medium text-bg")}
            >
              Add music
            </button>
            <button
              type="button"
              onClick={() => void restoreDemos()}
              className="mt-4 h-11 px-3 text-sm text-muted underline-offset-4 hover:text-fg hover:underline"
            >
              Hear the room tones
            </button>
          </div>
        )}
        {status === "ready" && tracks.length > 0 && visible.length === 0 && (
          <p className="px-4 py-10 text-center text-sm text-pretty text-muted">
            {lovedOnly && !query.trim()
              ? "No loved tracks yet. Tap the heart on a song."
              : `Nothing matches “${query.trim()}”.`}
          </p>
        )}
        {status === "ready" &&
          visible.map((track) => (
            <TrackRow key={track.id} track={track} current={track.id === currentId} playing={playing} />
          ))}
      </div>
      {status === "ready" && tracks.length > 0 && (
        <LibraryFooter
          hasDemos={hasDemos}
          importing={importing}
          confirmClear={confirmClear}
          onAskClear={() => setConfirmClear(true)}
          onCancelClear={() => setConfirmClear(false)}
          onRemoveDemos={() => void removeDemos()}
          onRestore={() => void restoreDemos()}
          onClear={() => {
            setConfirmClear(false);
            void clearAll();
          }}
        />
      )}
    </section>
  );
}

function LibraryFooter({
  hasDemos,
  importing,
  confirmClear,
  onAskClear,
  onCancelClear,
  onRemoveDemos,
  onRestore,
  onClear,
}: {
  hasDemos: boolean;
  importing: { done: number; total: number; label: string } | null;
  confirmClear: boolean;
  onAskClear: () => void;
  onCancelClear: () => void;
  onRemoveDemos: () => void;
  onRestore: () => void;
  onClear: () => void;
}) {
  return (
    <div className="space-y-2 border-t border-muted/20 px-4 py-3">
      {importing && (
        <p className="truncate text-xs tabular-nums text-muted">
          Adding {importing.done + 1} of {importing.total}
        </p>
      )}
      <p className="text-xs text-muted">Stored only on this device.</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {hasDemos ? (
          <button type="button" onClick={onRemoveDemos} className="h-11 text-xs text-muted hover:text-fg">
            Remove room tones
          </button>
        ) : (
          <button type="button" onClick={onRestore} className="h-11 text-xs text-muted hover:text-fg">
            Restore room tones
          </button>
        )}
        {confirmClear ? (
          <span className="flex items-center gap-2">
            <button type="button" onClick={onClear} className="h-11 text-xs text-primary">
              Remove all
            </button>
            <button type="button" onClick={onCancelClear} className="h-11 text-xs text-muted">
              Cancel
            </button>
          </span>
        ) : (
          <button type="button" onClick={onAskClear} className="h-11 text-xs text-muted hover:text-fg">
            Clear library
          </button>
        )}
      </div>
    </div>
  );
}
