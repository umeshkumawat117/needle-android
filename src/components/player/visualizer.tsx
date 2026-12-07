import { useEffect, useRef } from "react";
import { readSpectrum } from "@/lib/player/engine";

const BARS = 36;

export function Visualizer({ playing }: { playing: boolean }) {
  const refs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const paint = (level: number, index: number) => {
      const el = refs.current[index];
      if (!el) return;
      el.style.transform = `scaleY(${Math.max(0.06, level)})`;
      el.style.opacity = String(0.35 + Math.min(1, level) * 0.65);
    };
    if (reduce || !playing) {
      for (let i = 0; i < BARS; i++) paint(0.08, i);
      return;
    }
    const data = new Uint8Array(64);
    const levels = new Float32Array(BARS);
    let raf = 0;
    const loop = () => {
      readSpectrum(data);
      for (let i = 0; i < BARS; i++) {
        const idx = Math.min(50, Math.floor((i / (BARS - 1)) ** 1.55 * 50));
        const target = (data[idx] ?? 0) / 255;
        levels[i] += (target - levels[i]) * 0.35;
        paint(levels[i], i);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  return (
    <div className="flex h-16 w-full max-w-lg items-end gap-0.5" aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => (
        <span
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className="h-full flex-1 origin-bottom rounded-full bg-primary"
          style={{ transform: "scaleY(0.08)", opacity: 0.4 }}
        />
      ))}
    </div>
  );
}
