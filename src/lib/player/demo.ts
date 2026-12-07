import type { TrackRecord } from "@/lib/player/types";

const SR = 22050;

export const DEMO_IDS = ["demo-copper-hour", "demo-late-platform", "demo-window-rain"] as const;

type Osc = "sine" | "tri" | "pluck";

function midi(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

function addVoice(buf: Float32Array, freq: number, start: number, dur: number, gain: number, osc: Osc) {
  const i0 = Math.floor(start * SR);
  const n = Math.floor(dur * SR);
  for (let i = 0; i < n; i++) {
    const idx = i0 + i;
    if (idx < 0 || idx >= buf.length) continue;
    const t = i / SR;
    const phase = (freq * t) % 1;
    let sample = 0;
    if (osc === "sine") sample = Math.sin(2 * Math.PI * phase);
    else if (osc === "tri") sample = 2 * Math.abs(2 * phase - 1) - 1;
    else {
      sample =
        Math.sin(2 * Math.PI * phase) * Math.exp(-3.4 * t) +
        0.28 * Math.sin(4 * Math.PI * phase) * Math.exp(-7 * t);
    }
    let env = 1;
    if (osc !== "pluck") {
      const attack = 0.04;
      const release = Math.min(0.2, dur * 0.35);
      if (t < attack) env = t / attack;
      else if (t > dur - release) env = Math.max(0, (dur - t) / release);
    }
    buf[idx] += sample * env * gain;
  }
}

function finish(buf: Float32Array) {
  let peak = 0;
  for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
  const norm = peak > 0 ? 0.9 / peak : 1;
  const fadeIn = SR * 0.35;
  const fadeOut = SR * 1.4;
  for (let i = 0; i < buf.length; i++) {
    const inn = Math.min(1, i / fadeIn);
    const out = Math.min(1, (buf.length - 1 - i) / fadeOut);
    buf[i] = Math.tanh(buf[i] * norm * 1.1) * inn * out;
  }
}

function encodeWav(samples: Float32Array): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SR, true);
  view.setUint32(28, SR * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, x < 0 ? x * 0x8000 : x * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}

function copperHour(): Float32Array {
  const beat = 60 / 72;
  const bars = 8;
  const dur = bars * 4 * beat;
  const buf = new Float32Array(Math.floor(dur * SR));
  addVoice(buf, midi(45), 0, dur, 0.11, "sine");
  addVoice(buf, midi(52) * 1.003, 0, dur, 0.07, "sine");
  const line = [69, 72, 76, 72, 74, 72, 71, 69, 69, 67, 64, 67, 69, 69, 67, 64];
  line.forEach((note, i) => addVoice(buf, midi(note), i * beat, beat * 0.92, 0.2, "tri"));
  line.forEach((note, i) => addVoice(buf, midi(note + 12), (16 + i) * beat, beat * 0.9, 0.09, "sine"));
  finish(buf);
  return buf;
}

function latePlatform(): Float32Array {
  const bpm = 96;
  const eighth = 60 / bpm / 2;
  const steps = 8 * 8;
  const buf = new Float32Array(Math.floor(steps * eighth * SR));
  const arp = [62, 66, 69, 74, 69, 66, 62, 57];
  for (let i = 0; i < steps; i++) {
    addVoice(buf, midi(arp[i % arp.length]), i * eighth, eighth * 0.95, 0.22, "pluck");
    if (i % 8 === 0) addVoice(buf, midi(38), i * eighth, eighth * 6, 0.14, "sine");
    if (i % 8 === 4) addVoice(buf, midi(45), i * eighth, eighth * 3.2, 0.08, "sine");
  }
  finish(buf);
  return buf;
}

function windowRain(): Float32Array {
  const dur = 30;
  const buf = new Float32Array(Math.floor(dur * SR));
  addVoice(buf, midi(40), 0, dur, 0.13, "sine");
  addVoice(buf, midi(47) * 1.002, 0, dur, 0.07, "sine");
  const drops = [76, 79, 83, 79, 81, 76, 74, 79, 83, 86, 83, 79, 76, 74, 71, 74];
  drops.forEach((note, i) => {
    const t = 0.8 + i * 1.75;
    addVoice(buf, midi(note), t, 1.5, 0.15, "pluck");
    addVoice(buf, midi(note - 12), t + 0.02, 1.8, 0.05, "sine");
  });
  finish(buf);
  return buf;
}

function yieldTick() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function createDemoTracks(): Promise<Array<{ track: TrackRecord; audio: Blob }>> {
  const pieces: Array<{ id: string; title: string; build: () => Float32Array }> = [
    { id: "demo-copper-hour", title: "Copper Hour", build: copperHour },
    { id: "demo-late-platform", title: "Late Platform", build: latePlatform },
    { id: "demo-window-rain", title: "Window Rain", build: windowRain },
  ];
  const now = Date.now();
  const made: Array<{ track: TrackRecord; audio: Blob }> = [];
  for (let i = 0; i < pieces.length; i++) {
    await yieldTick();
    const piece = pieces[i];
    const samples = piece.build();
    made.push({
      audio: encodeWav(samples),
      track: {
        id: piece.id,
        title: piece.title,
        artist: "Needle Room",
        album: "Room Tones",
        year: "2026",
        duration: samples.length / SR,
        addedAt: now - i * 1000,
        favorite: false,
        demo: true,
        hasCover: false,
      },
    });
  }
  return made;
}
