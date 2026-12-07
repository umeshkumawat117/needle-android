import { cn } from "@/lib/cn";

export function Disc({
  cover,
  title,
  playing,
  className,
}: {
  cover: string | null;
  title: string;
  playing: boolean;
  className?: string;
}) {
  const letter = (title.trim()[0] || "N").toUpperCase();
  return (
    <div className={cn("relative mx-auto w-64 sm:w-72", className)}>
      <div className={cn("disc", playing && "is-on")}>
        <div className="disc-label">
          {cover ? (
            <img src={cover} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="font-display text-5xl">{letter}</span>
          )}
        </div>
        <div className="disc-hole" />
      </div>
      <div className={cn("tonearm", playing && "is-on")} />
    </div>
  );
}
