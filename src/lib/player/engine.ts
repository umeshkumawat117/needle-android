type Handlers = {
  onTime: (time: number, duration: number) => void;
  onEnded: () => void;
  onState: (playing: boolean) => void;
  onError: () => void;
};

export class Engine {
  private audio = new Audio();
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private bins = new Uint8Array(64);
  private url: string | null = null;
  private wired = false;
  private token = 0;

  constructor(private handlers: Handlers) {
    this.audio.preload = "auto";
    this.audio.setAttribute("data-needle-audio", "true");
    this.audio.addEventListener("timeupdate", () => this.emitTime());
    this.audio.addEventListener("loadedmetadata", () => this.emitTime());
    this.audio.addEventListener("ended", () => this.handlers.onEnded());
    this.audio.addEventListener("play", () => this.handlers.onState(true));
    this.audio.addEventListener("pause", () => this.handlers.onState(false));
    this.audio.addEventListener("error", () => {
      if (this.audio.error) this.handlers.onError();
    });
  }

  mount() {
    if (!this.audio.isConnected) document.body.appendChild(this.audio);
  }

  private emitTime() {
    const duration = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
    this.handlers.onTime(this.audio.currentTime || 0, duration);
  }

  private ensureGraph() {
    if (this.wired) return;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.82;
    const source = ctx.createMediaElementSource(this.audio);
    source.connect(analyser);
    analyser.connect(ctx.destination);
    this.ctx = ctx;
    this.analyser = analyser;
    this.wired = true;
  }

  async load(blob: Blob, startAt = 0): Promise<boolean> {
    this.ensureGraph();
    const token = ++this.token;
    if (this.url) URL.revokeObjectURL(this.url);
    const url = URL.createObjectURL(blob);
    this.url = url;
    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const cleanup = () => {
          this.audio.removeEventListener("loadedmetadata", ok);
          this.audio.removeEventListener("error", bad);
        };
        const finish = (error?: Error) => {
          if (settled) return;
          settled = true;
          cleanup();
          if (error) reject(error);
          else resolve();
        };
        const ok = () => finish();
        const bad = () => finish(new Error("unreadable"));
        // Attach listeners before changing src, then handle cached/instant metadata.
        this.audio.addEventListener("loadedmetadata", ok, { once: true });
        this.audio.addEventListener("error", bad, { once: true });
        this.audio.src = url;
        if (this.audio.readyState >= HTMLMediaElement.HAVE_METADATA) finish();
      });
    } catch (err) {
      if (token !== this.token) return false;
      throw err;
    }
    if (token !== this.token) return false;
    if (startAt > 0.25 && Number.isFinite(this.audio.duration)) {
      this.audio.currentTime = Math.min(startAt, Math.max(0, this.audio.duration - 0.25));
    }
    return true;
  }

  async play() {
    this.ensureGraph();
    if (this.ctx?.state === "suspended") await this.ctx.resume();
    try {
      await this.audio.play();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      throw err;
    }
  }

  pause() {
    this.audio.pause();
  }

  seek(time: number) {
    if (!Number.isFinite(time)) return;
    const duration = Number.isFinite(this.audio.duration) ? this.audio.duration : time;
    this.audio.currentTime = Math.min(Math.max(0, time), duration || time);
    this.emitTime();
  }

  setVolume(volume: number) {
    try {
      this.audio.volume = Math.min(1, Math.max(0, volume));
    } catch {
      /* iOS ignores element volume */
    }
  }

  clear() {
    this.token++;
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
  }

  readSpectrum(into: Uint8Array): boolean {
    if (!this.analyser) return false;
    this.analyser.getByteFrequencyData(this.bins as Uint8Array<ArrayBuffer>);
    into.set(this.bins.subarray(0, into.length));
    return true;
  }
}

let engine: Engine | null = null;

export function getEngine(handlers: Handlers): Engine {
  if (!engine) engine = new Engine(handlers);
  return engine;
}

export function readSpectrum(into: Uint8Array): boolean {
  return engine?.readSpectrum(into) ?? false;
}
