import { ChevronUp, Heart, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Timer, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/player/format";
import { usePlayer } from "@/lib/player/store";
import { useCover } from "@/components/player/use-cover";

const press = "transition-transform duration-150 ease-out active:not-disabled:scale-[0.96]";

function IconSwap({ playing }: { playing: boolean }) {
  const icon = "col-start-1 row-start-1 size-6 fill-current transition-[opacity,filter,scale] duration-300 ease-[cubic-bezier(0.2,0,0,1)]";
  return (
    <span className="inline-grid size-6 place-items-center">
      <Play className={cn(icon, playing ? "scale-[0.25] opacity-0 blur-[4px]" : "scale-100 opacity-100 blur-none")} />
      <Pause className={cn(icon, playing ? "scale-100 opacity-100 blur-none" : "scale-[0.25] opacity-0 blur-[4px]")} />
    </span>
  );
}

export function Transport({ onOpenStage, stageOpen }: { onOpenStage?: () => void; stageOpen?: boolean }) {
  const currentId = usePlayer((s) => s.currentId);
  const tracks = usePlayer((s) => s.tracks);
  const playing = usePlayer((s) => s.playing);
  const time = usePlayer((s) => s.time);
  const duration = usePlayer((s) => s.duration);
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const sleepUntil = usePlayer((s) => s.sleepUntil);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const previewTime = usePlayer((s) => s.previewTime);
  const setScrubbing = usePlayer((s) => s.setScrubbing);
  const commitSeek = usePlayer((s) => s.commitSeek);
  const setVolume = usePlayer((s) => s.setVolume);
  const toggleMute = usePlayer((s) => s.toggleMute);
  const toggleShuffle = usePlayer((s) => s.toggleShuffle);
  const cycleRepeat = usePlayer((s) => s.cycleRepeat);
  const toggleFavorite = usePlayer((s) => s.toggleFavorite);
  const setSleep = usePlayer((s) => s.setSleep);
  const track = tracks.find((item) => item.id === currentId) ?? null;
  const cover = useCover(track?.id ?? null, Boolean(track?.hasCover));
  const scrub = useRef(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!sleepUntil) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [sleepUntil]);

  const remain = sleepUntil ? Math.max(0, sleepUntil - now) : 0;
  const pct = duration > 0 ? Math.min(100, Math.max(0, (time / duration) * 100)) : 0;
  const letter = (track?.title.trim()[0] || "N").toUpperCase();

  return (
    <div className="safe-pad border-t border-muted/20 bg-bg px-3 pt-1 sm:px-5">
      {track && onOpenStage && !stageOpen && (
        <button
          type="button"
          onClick={onOpenStage}
          className="flex h-14 w-full items-center gap-3 text-left md:hidden"
        >
          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-primary text-bg">
            {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <span className="font-display text-lg">{letter}</span>}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{track.title}</span>
            <span className="block truncate text-xs text-muted">{track.artist}</span>
          </span>
          <ChevronUp className="size-5 text-muted" />
        </button>
      )}
      <label className="sr-only" htmlFor="seek">
        Seek
      </label>
      <input
        id="seek"
        className="range"
        type="range"
        min={0}
        max={duration || 0}
        step={0.1}
        value={Math.min(time, duration || 0)}
        disabled={!track}
        style={{ "--pct": `${pct}%` } as CSSProperties}
        onPointerDown={(e) => {
          scrub.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          setScrubbing(true);
        }}
        onInput={(e) => {
          const nextTime = Number(e.currentTarget.value);
          if (scrub.current) previewTime(nextTime);
          else commitSeek(nextTime);
        }}
        onPointerUp={(e) => {
          scrub.current = false;
          commitSeek(Number(e.currentTarget.value));
        }}
        onPointerCancel={() => {
          scrub.current = false;
          setScrubbing(false);
        }}
      />
      <div className="flex justify-between px-1 text-xs tabular-nums text-muted">
        <span>{formatTime(time)}</span>
        <span>{formatTime(duration)}</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <div className="flex items-center">
          <button
            type="button"
            aria-label="Shuffle"
            aria-pressed={shuffle}
            onClick={toggleShuffle}
            className={cn(press, "grid size-11 place-items-center rounded-full", shuffle ? "text-primary" : "text-muted")}
          >
            <Shuffle className="size-5" />
          </button>
          <button
            type="button"
            aria-label="Previous"
            onClick={() => void prev()}
            className={cn(press, "grid size-11 place-items-center rounded-full text-fg")}
          >
            <SkipBack className="size-5 fill-current" />
          </button>
          <button
            type="button"
            aria-label={playing ? "Pause" : "Play"}
            onClick={() => void toggle()}
            disabled={!track && tracks.length === 0}
            className={cn(press, "mx-1 grid size-14 place-items-center rounded-full bg-primary text-bg disabled:opacity-40")}
          >
            <IconSwap playing={playing} />
          </button>
          <button
            type="button"
            aria-label="Next"
            onClick={() => void next()}
            className={cn(press, "grid size-11 place-items-center rounded-full text-fg")}
          >
            <SkipForward className="size-5 fill-current" />
          </button>
          <button
            type="button"
            aria-label={repeat === "one" ? "Repeat one" : repeat === "all" ? "Repeat all" : "Repeat off"}
            aria-pressed={repeat !== "off"}
            onClick={cycleRepeat}
            className={cn(press, "grid size-11 place-items-center rounded-full", repeat === "off" ? "text-muted" : "text-primary")}
          >
            {repeat === "one" ? <Repeat1 className="size-5" /> : <Repeat className="size-5" />}
          </button>
        </div>
        <div className="flex items-center">
          {track && (
            <button
              type="button"
              aria-label={track.favorite ? "Unlove" : "Love"}
              aria-pressed={track.favorite}
              onClick={() => toggleFavorite(track.id)}
              className={cn(press, "grid size-11 place-items-center rounded-full", track.favorite ? "text-primary" : "text-muted")}
            >
              <Heart className={cn("size-5", track.favorite && "fill-current")} />
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              aria-label={sleepUntil ? `Sleep timer, ${formatTime(remain / 1000)} left` : "Sleep timer"}
              aria-expanded={sleepOpen}
              onClick={() => setSleepOpen((open) => !open)}
              className={cn(
                press,
                "grid size-11 place-items-center rounded-full",
                sleepUntil ? "text-primary" : "text-muted",
              )}
            >
              <Timer className="size-5" />
            </button>
            {sleepOpen && (
              <div className="absolute right-0 bottom-full z-20 mb-2 w-40 rounded-2xl bg-surface p-2 ring-1 ring-muted/25">
                {[15, 30, 45, 90].map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    className="h-11 w-full rounded-xl px-3 text-left text-sm hover:bg-fg/5"
                    onClick={() => {
                      setSleep(minutes);
                      setSleepOpen(false);
                    }}
                  >
                    {minutes} min
                  </button>
                ))}
                <button
                  type="button"
                  className="h-11 w-full rounded-xl px-3 text-left text-sm text-muted hover:bg-fg/5"
                  onClick={() => {
                    setSleep(null);
                    setSleepOpen(false);
                  }}
                >
                  Off
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label={muted ? "Unmute" : "Mute"}
            onClick={toggleMute}
            className={cn(press, "grid size-11 place-items-center rounded-full text-fg")}
          >
            {muted || volume === 0 ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
          </button>
          <label className="sr-only" htmlFor="volume">
            Volume
          </label>
          <input
            id="volume"
            className="range hidden w-28 sm:block"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            style={{ "--pct": `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
            onInput={(e) => setVolume(Number(e.currentTarget.value))}
          />
        </div>
      </div>
      <p className="hidden pb-1 text-center text-xs text-muted lg:block">Space plays · arrows seek and change volume</p>
    </div>
  );
}
