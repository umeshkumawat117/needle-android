import { useEffect, useState } from "react";
import { coverCache, libraryDb, usePlayer } from "@/lib/player/store";

export function useCover(id: string | null, hasCover: boolean): string | null {
  const ready = usePlayer((s) => s.status === "ready");
  const [url, setUrl] = useState<string | null>(id ? (coverCache.get(id) ?? null) : null);

  useEffect(() => {
    if (!id || !hasCover || !ready) {
      setUrl(id ? (coverCache.get(id) ?? null) : null);
      return;
    }
    const cached = coverCache.get(id);
    if (cached) {
      setUrl(cached);
      return;
    }
    const library = libraryDb();
    if (!library) return;
    let cancel = false;
    void library.getCover(id).then((blob) => {
      if (!blob || cancel) return;
      const next = URL.createObjectURL(blob);
      coverCache.set(id, next);
      setUrl(next);
    });
    return () => {
      cancel = true;
    };
  }, [id, hasCover, ready]);

  return url;
}
