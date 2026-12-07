import { Disc3, Plus, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Toaster, toast } from "sonner";
import { cn } from "@/lib/cn";
import { usePlayer } from "@/lib/player/store";
import { Library } from "@/components/player/library";
import { Stage } from "@/components/player/stage";
import { Transport } from "@/components/player/transport";

const press = "transition-transform duration-150 ease-out active:not-disabled:scale-[0.96]";

export function NeedleApp() {
  const boot = usePlayer((s) => s.boot);
  const addFiles = usePlayer((s) => s.addFiles);
  const setQuery = usePlayer((s) => s.setQuery);
  const query = usePlayer((s) => s.query);
  const playing = usePlayer((s) => s.playing);
  const currentId = usePlayer((s) => s.currentId);
  const tracks = usePlayer((s) => s.tracks);
  const sleepUntil = usePlayer((s) => s.sleepUntil);
  const status = usePlayer((s) => s.status);
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [stageOpen, setStageOpen] = useState(false);
  const dragDepth = useRef(0);

  useEffect(() => {
    void boot();
  }, [boot]);

  useEffect(() => {
    const track = tracks.find((item) => item.id === currentId);
    document.title = track && playing ? `${track.title} — Needle` : "Needle";
  }, [tracks, currentId, playing]);

  useEffect(() => {
    if (!sleepUntil) return;
    const id = window.setInterval(() => {
      if (Date.now() >= (usePlayer.getState().sleepUntil ?? Infinity)) {
        usePlayer.getState().pause();
        usePlayer.getState().setSleep(null);
        toast("Sleep timer — playback paused");
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [sleepUntil]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      const state = usePlayer.getState();
      if (e.code === "Space" && tag !== "BUTTON" && tag !== "A") {
        e.preventDefault();
        void state.toggle();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        state.commitSeek(state.time + 5);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        state.commitSeek(state.time - 5);
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        state.setVolume(state.volume + 0.05);
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        state.setVolume(state.volume - 0.05);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const enter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      dragDepth.current += 1;
      setDrag(true);
    };
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    };
    const leave = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDrag(false);
    };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      dragDepth.current = 0;
      setDrag(false);
      if (e.dataTransfer.files.length) void usePlayer.getState().addFiles(e.dataTransfer.files);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);

  const current = tracks.find((track) => track.id === currentId);
  const openPicker = () => fileRef.current?.click();

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg text-fg">
      <header className={cn("px-4 pt-4 pb-3 sm:px-6", stageOpen && "max-md:hidden")}>
        <div className="flex items-center gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-bg">
              <Disc3 className="size-5" />
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-xl leading-none">Needle</h1>
              <p className="mt-1 truncate text-xs text-muted">Local listening room</p>
            </div>
          </div>
          <div className="ml-auto flex flex-1 items-center justify-end gap-2 md:max-w-md">
            <label className="relative hidden min-w-0 flex-1 md:block">
              <span className="sr-only">Search</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search the library"
                autoComplete="off"
                spellCheck={false}
                className="h-11 w-full rounded-full bg-surface pr-4 pl-10 text-sm text-fg ring-1 ring-muted/25 outline-none placeholder:text-muted focus:ring-primary"
              />
            </label>
            <button
              type="button"
              onClick={openPicker}
              disabled={status !== "ready"}
              aria-label="Add music"
              className={cn(press, "grid size-11 place-items-center rounded-full bg-primary text-bg disabled:opacity-40 md:hidden")}
            >
              <Plus className="size-5" />
            </button>
            <button
              type="button"
              onClick={openPicker}
              disabled={status !== "ready"}
              className={cn(
                press,
                "hidden h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-bg disabled:opacity-40 md:inline-flex",
              )}
            >
              <Plus className="size-4" />
              Add music
            </button>
          </div>
        </div>
        <label className="relative mt-3 block md:hidden">
          <span className="sr-only">Search</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the library"
            autoComplete="off"
            spellCheck={false}
            className="h-11 w-full rounded-full bg-surface pr-4 pl-10 text-sm text-fg ring-1 ring-muted/25 outline-none placeholder:text-muted focus:ring-primary"
          />
        </label>
      </header>
      <div className="flex min-h-0 flex-1 md:border-t md:border-muted/15">
        <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col md:max-w-96 md:border-r md:border-muted/20", stageOpen && "max-md:hidden")}>
          <Library onAdd={openPicker} />
        </div>
        <Stage
          onClose={stageOpen ? () => setStageOpen(false) : undefined}
          className={cn(stageOpen ? "flex" : "hidden", "md:flex")}
        />
      </div>
      <Transport onOpenStage={() => setStageOpen(true)} stageOpen={stageOpen} />
      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.mp3,.flac,.wav,.ogg,.m4a,.aac,.aiff,.opus,.webm"
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files?.length) void addFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {drag && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-bg/85 px-6 backdrop-blur-sm">
          <div className="rounded-3xl px-8 py-8 text-center ring-1 ring-primary">
            <p className="font-display text-4xl">Drop to add</p>
            <p className="mt-2 text-sm text-muted">Files stay on this device</p>
          </div>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {current ? `${playing ? "Playing" : "Paused"}, ${current.title} by ${current.artist}` : "Nothing playing"}
      </p>
      <Toaster
        position="top-center"
        theme="dark"
        toastOptions={{
          style: {
            background: "var(--color-surface)",
            color: "var(--color-fg)",
            border: "1px solid color-mix(in oklab, var(--color-muted) 30%, transparent)",
          },
        }}
      />
    </div>
  );
}
