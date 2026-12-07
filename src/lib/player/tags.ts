import type { ParsedTags } from "@/lib/player/types";

const AUDIO_EXT = /\.(mp3|flac|wav|wave|ogg|oga|opus|m4a|aac|aiff|aif|mp4|webm)$/i;

export function isAudioFile(file: File): boolean {
  if (file.type.startsWith("audio/")) return true;
  if (file.type === "video/mp4" && AUDIO_EXT.test(file.name)) return true;
  return AUDIO_EXT.test(file.name);
}

export function tagsFromName(name: string): { title: string; artist: string } {
  const base = name.replace(/\.[^./\\]+$/, "").replace(/[_]+/g, " ").trim();
  const stripped = base.replace(/^\d{1,3}[\s.\-–]+/, "");
  const parts = stripped.split(/\s+[-–—]\s+/);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return { artist: tidy(parts[0]) || "Unknown artist", title: tidy(parts.slice(1).join(" - ")) || "Untitled" };
  }
  return { artist: "Unknown artist", title: tidy(stripped) || "Untitled" };
}

export function resolveTrackMeta(parsed: ParsedTags, filename: string) {
  const fromName = tagsFromName(filename);
  return {
    title: parsed.title || fromName.title,
    artist: parsed.artist || fromName.artist,
    album: parsed.album || "",
    year: parsed.year || "",
  };
}

export async function parseFile(file: Blob): Promise<ParsedTags> {
  const headLen = Math.min(file.size, 2 * 1024 * 1024);
  const head = new Uint8Array(await file.slice(0, headLen).arrayBuffer());
  const tailStart = Math.max(0, file.size - 128);
  const tail = new Uint8Array(await file.slice(tailStart).arrayBuffer());
  return parseBytes(head, tail);
}

export function parseBytes(head: Uint8Array, tail: Uint8Array): ParsedTags {
  const id3 = parseId3(head);
  const flac = head[0] === 0x66 && head[1] === 0x4c && head[2] === 0x61 && head[3] === 0x43 ? parseFlac(head) : {};
  const sniff = sniffLoose(head);
  const v1 = parseId3v1(tail);
  const cover = id3.cover ?? flac.cover ?? sniff.cover ?? null;
  return {
    title: id3.title || flac.title || sniff.title || v1.title,
    artist: id3.artist || flac.artist || sniff.artist || v1.artist,
    album: id3.album || flac.album || sniff.album || v1.album,
    year: id3.year || flac.year || sniff.year || v1.year,
    cover,
  };
}

function asBlob(bytes: Uint8Array, type: string): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type });
}

function tidy(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const text = value.replace(/\0/g, "").replace(/\s+/g, " ").trim();
  return text || undefined;
}

function readSynchsafe(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function readBe32(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
}

function deunsync(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < data.length; i++) {
    out.push(data[i]);
    if (data[i] === 0xff && data[i + 1] === 0x00) i++;
  }
  return Uint8Array.from(out);
}

function decodeEncoded(enc: number, data: Uint8Array): string {
  const slice = trimTerminator(enc, data);
  try {
    if (enc === 0) return new TextDecoder("iso-8859-1").decode(slice);
    if (enc === 1) return new TextDecoder("utf-16").decode(slice);
    if (enc === 2) return new TextDecoder("utf-16be").decode(slice);
    return new TextDecoder("utf-8").decode(slice);
  } catch {
    return "";
  }
}

function trimTerminator(enc: number, data: Uint8Array): Uint8Array {
  if (enc === 1 || enc === 2) {
    for (let i = 0; i + 1 < data.length; i += 2) {
      if (data[i] === 0 && data[i + 1] === 0) return data.subarray(0, i);
    }
    return data;
  }
  const zero = data.indexOf(0);
  return zero >= 0 ? data.subarray(0, zero) : data;
}

function readTextFrame(frame: Uint8Array): string | undefined {
  if (frame.length < 2) return undefined;
  return tidy(decodeEncoded(frame[0], frame.subarray(1)));
}

function readApic(frame: Uint8Array): Blob | null {
  if (frame.length < 6) return null;
  const enc = frame[0];
  let i = 1;
  const mimeEnd = frame.indexOf(0, i);
  if (mimeEnd < 0) return null;
  let mime = new TextDecoder("iso-8859-1").decode(frame.subarray(i, mimeEnd)).trim();
  i = mimeEnd + 1;
  if (i >= frame.length) return null;
  i += 1;
  if (enc === 1 || enc === 2) {
    while (i + 1 < frame.length && !(frame[i] === 0 && frame[i + 1] === 0)) i += 2;
    i = Math.min(frame.length, i + 2);
  } else {
    const descEnd = frame.indexOf(0, i);
    i = descEnd < 0 ? frame.length : descEnd + 1;
  }
  if (i >= frame.length - 32) return null;
  const image = frame.subarray(i);
  if (!mime || mime === "image/jpg") mime = image[0] === 0x89 ? "image/png" : "image/jpeg";
  return asBlob(image, mime);
}

function parseId3(bytes: Uint8Array): Partial<ParsedTags> {
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return {};
  const ver = bytes[3];
  if (ver < 2 || ver > 4) return {};
  const flags = bytes[5];
  const tagSize = readSynchsafe(bytes, 6);
  let raw = bytes.subarray(10, Math.min(bytes.length, 10 + tagSize));
  if (flags & 0x80) raw = deunsync(raw);
  let offset = 0;
  if (flags & 0x40 && raw.length >= 4) {
    const ext = ver >= 4 ? readSynchsafe(raw, 0) : readBe32(raw, 0) >>> 0;
    offset = ver >= 4 ? 4 + ext : ext;
  }
  const out: Partial<ParsedTags> = {};
  if (ver === 2) {
    while (offset + 6 <= raw.length) {
      if (raw[offset] === 0) break;
      const id = String.fromCharCode(raw[offset], raw[offset + 1], raw[offset + 2]);
      const size = (raw[offset + 3] << 16) | (raw[offset + 4] << 8) | raw[offset + 5];
      offset += 6;
      if (size <= 0 || offset + size > raw.length) break;
      const frame = raw.subarray(offset, offset + size);
      offset += size;
      if (id === "TT2") out.title = readTextFrame(frame) || out.title;
      else if (id === "TP1") out.artist = readTextFrame(frame) || out.artist;
      else if (id === "TAL") out.album = readTextFrame(frame) || out.album;
      else if (id === "TYE") out.year = readTextFrame(frame)?.slice(0, 4) || out.year;
      else if (id === "PIC" && !out.cover) out.cover = readPicV22(frame);
    }
    return out;
  }
  while (offset + 10 <= raw.length) {
    if (raw[offset] === 0) break;
    const id = String.fromCharCode(raw[offset], raw[offset + 1], raw[offset + 2], raw[offset + 3]);
    const formatFlags = raw[offset + 9];
    const size = ver >= 4 ? readSynchsafe(raw, offset + 4) : readBe32(raw, offset + 4) >>> 0;
    offset += 10;
    if (size <= 0 || offset + size > raw.length) break;
    let frame = raw.subarray(offset, offset + size);
    offset += size;
    if (ver >= 4 && formatFlags & 0x02) frame = deunsync(frame);
    if (ver >= 4 && formatFlags & 0x01 && frame.length >= 4) frame = frame.subarray(4);
    if (id === "TIT2") out.title = readTextFrame(frame) || out.title;
    else if (id === "TPE1" || (id === "TPE2" && !out.artist)) out.artist = readTextFrame(frame) || out.artist;
    else if (id === "TALB") out.album = readTextFrame(frame) || out.album;
    else if (id === "TYER" || id === "TDRC") out.year = readTextFrame(frame)?.slice(0, 4) || out.year;
    else if (id === "APIC" && !out.cover) out.cover = readApic(frame);
  }
  return out;
}

function readPicV22(frame: Uint8Array): Blob | null {
  if (frame.length < 8) return null;
  const format = String.fromCharCode(frame[1], frame[2], frame[3]).toUpperCase();
  let i = 5;
  if (frame[0] === 1 || frame[0] === 2) {
    while (i + 1 < frame.length && !(frame[i] === 0 && frame[i + 1] === 0)) i += 2;
    i += 2;
  } else {
    const end = frame.indexOf(0, i);
    i = end < 0 ? frame.length : end + 1;
  }
  if (i >= frame.length - 32) return null;
  const mime = format === "PNG" ? "image/png" : "image/jpeg";
  return asBlob(frame.subarray(i), mime);
}

function parseId3v1(tail: Uint8Array): Partial<ParsedTags> {
  if (tail.length < 128) return {};
  const start = tail.length - 128;
  if (tail[start] !== 0x54 || tail[start + 1] !== 0x41 || tail[start + 2] !== 0x47) return {};
  const latin = (offset: number, length: number) => {
    const slice = tail.subarray(start + offset, start + offset + length);
    const zero = slice.indexOf(0);
    return tidy(new TextDecoder("iso-8859-1").decode(zero >= 0 ? slice.subarray(0, zero) : slice));
  };
  return {
    title: latin(3, 30),
    artist: latin(33, 30),
    album: latin(63, 30),
    year: latin(93, 4),
  };
}

function parseFlac(bytes: Uint8Array): Partial<ParsedTags> {
  let offset = 4;
  const out: Partial<ParsedTags> = {};
  for (let n = 0; n < 16 && offset + 4 <= bytes.length; n++) {
    const last = (bytes[offset] & 0x80) !== 0;
    const type = bytes[offset] & 0x7f;
    const size = (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
    offset += 4;
    if (size < 0 || offset + size > bytes.length) break;
    const block = bytes.subarray(offset, offset + size);
    offset += size;
    if (type === 4) Object.assign(out, parseVorbisComment(block));
    else if (type === 6 && !out.cover) out.cover = parseFlacPicture(block);
    if (last) break;
  }
  return out;
}

function parseVorbisComment(block: Uint8Array): Partial<ParsedTags> {
  if (block.length < 8) return {};
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
  const vendor = view.getUint32(0, true);
  let offset = 4 + vendor;
  if (offset + 4 > block.length) return {};
  const count = view.getUint32(offset, true);
  offset += 4;
  const out: Partial<ParsedTags> = {};
  for (let i = 0; i < count && offset + 4 <= block.length; i++) {
    const len = view.getUint32(offset, true);
    offset += 4;
    if (offset + len > block.length) break;
    const entry = new TextDecoder("utf-8").decode(block.subarray(offset, offset + len));
    offset += len;
    const eq = entry.indexOf("=");
    if (eq < 1) continue;
    const key = entry.slice(0, eq).toUpperCase();
    const value = tidy(entry.slice(eq + 1));
    if (!value) continue;
    if (key === "TITLE") out.title = value;
    else if (key === "ARTIST" || (key === "ALBUMARTIST" && !out.artist)) out.artist = value;
    else if (key === "ALBUM") out.album = value;
    else if (key === "DATE" || key === "YEAR") out.year = value.slice(0, 4);
  }
  return out;
}

function parseFlacPicture(block: Uint8Array): Blob | null {
  if (block.length < 32) return null;
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
  let offset = 4;
  const mimeLen = view.getUint32(offset);
  offset += 4;
  if (offset + mimeLen > block.length) return null;
  let mime = new TextDecoder("iso-8859-1").decode(block.subarray(offset, offset + mimeLen));
  offset += mimeLen;
  if (offset + 4 > block.length) return null;
  const descLen = view.getUint32(offset);
  offset += 4 + descLen + 16;
  if (offset + 4 > block.length) return null;
  const dataLen = view.getUint32(offset);
  offset += 4;
  if (dataLen < 32 || offset + dataLen > block.length) return null;
  if (!mime) mime = "image/jpeg";
  return asBlob(block.subarray(offset, offset + dataLen), mime);
}

function sniffLoose(bytes: Uint8Array): Partial<ParsedTags> {
  const latin = new TextDecoder("iso-8859-1").decode(bytes.subarray(0, Math.min(bytes.length, 262144)));
  const out: Partial<ParsedTags> = {};
  if (latin.startsWith("OggS") || latin.includes("vorbis") || latin.includes("OpusHead")) {
    out.title = grabLoose(latin, "TITLE");
    out.artist = grabLoose(latin, "ARTIST");
    out.album = grabLoose(latin, "ALBUM");
    out.year = grabLoose(latin, "DATE")?.slice(0, 4);
  }
  if (latin.includes("©nam") || latin.includes("covr")) {
    out.title = out.title || readAtom(bytes, "©nam");
    out.artist = out.artist || readAtom(bytes, "©ART");
    out.album = out.album || readAtom(bytes, "©alb");
    out.year = out.year || readAtom(bytes, "©day")?.slice(0, 4);
    out.cover = extractCovr(bytes);
  }
  return out;
}

function grabLoose(text: string, key: string): string | undefined {
  const token = `${key}=`;
  const idx = text.indexOf(token);
  if (idx < 0) return undefined;
  let end = idx + token.length;
  const start = end;
  while (end < text.length && end < start + 240) {
    const code = text.charCodeAt(end);
    if (code < 32) break;
    end++;
  }
  return tidy(text.slice(start, end));
}

function readAtom(bytes: Uint8Array, key: string): string | undefined {
  const latin = new TextDecoder("iso-8859-1").decode(bytes);
  const idx = latin.indexOf(key);
  if (idx < 0) return undefined;
  const dataIdx = latin.indexOf("data", idx);
  if (dataIdx < 0 || dataIdx - idx > 24) return undefined;
  const start = dataIdx + 4 + 8;
  if (start >= bytes.length) return undefined;
  let end = start;
  while (end < bytes.length && end < start + 300 && bytes[end] >= 32) end++;
  return tidy(new TextDecoder("utf-8").decode(bytes.subarray(start, end)));
}

function extractCovr(bytes: Uint8Array): Blob | null {
  const latin = new TextDecoder("iso-8859-1").decode(bytes);
  const idx = latin.indexOf("covr");
  if (idx < 0) return null;
  const window = bytes.subarray(idx, Math.min(bytes.length, idx + 1_500_000));
  const jpeg = indexOfBytes(window, [0xff, 0xd8, 0xff]);
  if (jpeg >= 0) {
    let end = jpeg + 3;
    while (end + 1 < window.length && end < jpeg + 1_200_000) {
      if (window[end] === 0xff && window[end + 1] === 0xd9) {
        return asBlob(window.subarray(jpeg, end + 2), "image/jpeg");
      }
      end++;
    }
  }
  const png = indexOfBytes(window, [0x89, 0x50, 0x4e, 0x47]);
  if (png >= 0) {
    const endMark = indexOfBytes(window.subarray(png), [0x49, 0x45, 0x4e, 0x44]);
    if (endMark > 0) {
      return asBlob(window.subarray(png, png + endMark + 8), "image/png");
    }
  }
  return null;
}

function indexOfBytes(hay: Uint8Array, needle: number[]): number {
  outer: for (let i = 0; i <= hay.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (hay[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}
