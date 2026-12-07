import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { queueOf, upcomingOf, usePlayer } from "@/lib/player/store";
import { Disc } from "@/components/player/disc";
import { useCover } from "@/components/player/use-cover";
import { Visualizer } from "@/components/player/visualizer";

const press = "transition-transform duration-150 ease-out active:scale-[0.96]";

export function Stage({ onClose, className }: { onClose?: () => void; className?: string }) {
  const tracks = usePlayer((s) => s.tracks);
  const sort = usePlayer((s) => s.sort);
  const query = usePlayer((s) => s.query);
  const lovedOnly = usePlayer((s) => s.lovedOnly);
  const currentId = usePlayer((s) => s.currentId);
  const playing = usePlayer((s) => s.playing);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const play = usePlayer((s) => s.play);
  const list = queueOf({ tracks, sort, query, lovedOnly });
  const current = tracks.find((track) => track.id === currentId) ?? null;
  const cover = useCover(current?.id ?? null, Boolean(current?.hasCover));
  const upcoming = upcomingOf({ tracks, sort, query, lovedOnly, shuffle, currentId, repeat }, 3);
  const index = list.findIndex((track) => track.id === currentId);

  return (
    <section
      aria-label="Now playing"
      className={cn("relative min-h-0 min-w-0 flex-1 flex-col overflow-y-auto", className)}
    >
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close now playing"
          className={cn(press, "absolute top-2 left-3 z-10 grid size-11 place-items-center rounded-full bg-surface text-fg md:hidden")}
        >
          <ChevronDown className="size-5" />
        </button>
      )}
      <div className="flex min-h-full flex-col items-center justify-center px-6 py-8">
        <div className="pointer-events-none absolute top-16 left-1/2 size-72 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
        {current ? (
          <>
            <Disc cover={cover} title={current.title} playing={playing} />
            <p className="mt-8 text-xs tabular-nums text-muted">
              {index >= 0 ? `${index + 1} of ${list.length}` : "Now playing"}
            </p>
            <h2 className="mt-2 max-w-xl text-center font-display text-4xl leading-tight text-fg sm:text-5xl">
              {current.title}
            </h2>
            <p className="mt-2 text-center text-base text-muted">{current.artist}</p>
            {current.album && <p className="mt-1 text-center text-sm text-muted">{current.album}</p>}
            <div className="mt-8 w-full max-w-lg">
              <Visualizer playing={playing} />
            </div>
            <div className="mt-8 w-full max-w-md">
              <h3 className="font-display text-xl">Up next</h3>
              {shuffle ? (
                <p className="mt-2 text-sm text-muted">Shuffle is choosing the next track.</p>
              ) : upcoming.length === 0 ? (
                <p className="mt-2 text-sm text-muted">
                  {repeat === "off" ? "That's the end of the queue." : "It returns to the start."}
                </p>
              ) : (
                <ol className="mt-2">
                  {upcoming.map((track) => (
                    <li key={track.id}>
                      <button
                        type="button"
                        onClick={() => void play(track.id)}
                        className="flex h-11 w-full min-w-0 items-center gap-3 text-left text-sm"
                      >
                        <span className="min-w-0 flex-1 truncate text-fg">{track.title}</span>
                        <span className="shrink-0 truncate text-muted">{track.artist}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </>
        ) : (
          <div className="text-center">
            <Disc cover={null} title="Needle" playing={false} />
            <h2 className="mt-8 font-display text-4xl">Nothing on the platter</h2>
            <p className="mt-2 text-sm text-muted">Choose a track from the library.</p>
          </div>
        )}
      </div>
    </section>
  );
}
