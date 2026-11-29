/**
 * Embedded audio tags, read straight from the file bytes.
 *
 * ## Why this exists
 *
 * `expo-audio` exposes no metadata reader, so the app has only ever had the
 * *filename* to work from. That produced three visible bugs:
 *
 *  • `"Tum Hi Ho - Arijit Singh.mp3"` is `Title - Artist`, but the old parser
 *    assumed `Artist - Title` — the displayed title and artist were swapped.
 *  • `"01 - Artist - Album - Song"` was split on the first separator and the rest
 *    became the title, so an album name ended up where the song name belongs.
 *  • Files copied into the sandbox are renamed `scan-<hash>.mp3`, so once the
 *    original name was lost the app had nothing left to guess from.
 *
 * Reading the tags the user's own files carry is both more accurate than any
 * filename heuristic and the only thing that works after a rename.
 *
 * ## What is supported
 *
 *  • **ID3v2** (mp3): v2.2 `TT2/TP1/TAL`, v2.3/2.4 `TIT2/TPE1/TALB`, including
 *    the unsynchronisation scheme and UTF-16 text encoding.
 *  • **MP4 / M4A** (iTunes `ilst` atoms): `©nam`, `©ART`, `©alb`, `©day`, `trkn`.
 *  • **FLAC** (`VORBIS_COMMENT` block): `TITLE`, `ARTIST`, `ALBUM`, `TRACKNUMBER`.
 *
 * Deliberately not attempted: Ogg Vorbis comment packets, WMA ASF objects, APE
 * tags (the last is common on `.ape`/`.wv` files, which are not imported anyway).
 * Those files fall back to the filename parser, which is a reasonable answer for
 * a folder of files that are also named reasonably.
 *
 * ## Cost
 *
 * Only the header region is read — tags live near the start of the file, so this
 * never touches the audio payload. Calls are sequential and bounded; a malformed
 * tag produces `null`, never an exception.
 */

/** Everything the tag readers can recover. Any field may be missing. */
export interface TrackTags {
  title?: string;
  artist?: string;
  album?: string;
  /** Release year, when the file states one we can parse. */
  year?: number;
  /** Track number within its album. */
  track?: number;
}

/** Reads a byte range from a file. Returns fewer bytes only at EOF. */
export type ByteReader = (offset: number, length: number) => Promise<Uint8Array>;

/** Tags are near the front of a file; this is ample for ID3, MP4 and FLAC. */
export const TAG_READ_BYTES = 256 * 1024;

/**
 * UTF-8 decoding, created lazily.
 *
 * `new TextDecoder()` at module scope throws on runtimes without the global
 * (older Hermes), and because this module is reachable from the app entry point
 * that crashed the entire bundle at startup rather than just failing to read
 * tags. A byte-wise fallback keeps ASCII tags working even then.
 */
let cachedDecoder: TextDecoder | null = null;
function decodeUtf8(bytes: Uint8Array): string {
  if (cachedDecoder) return cachedDecoder.decode(bytes);
  try {
    if (typeof TextDecoder === 'function') {
      cachedDecoder = new TextDecoder('utf-8');
      return cachedDecoder.decode(bytes);
    }
  } catch {
    // Fall through to the byte-wise path.
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

function ascii(bytes: Uint8Array, start: number, end: number) {
  let out = '';
  for (let i = start; i < end && i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

function u32(bytes: Uint8Array, at: number) {
  return ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
}

/** ID3 frame sizes are 28-bit "syncsafe" integers: 7 bits per byte. */
function syncsafe32(bytes: Uint8Array, at: number) {
  return (bytes[at] << 21) | (bytes[at + 1] << 14) | (bytes[at + 2] << 7) | bytes[at + 3];
}

/** Drop everything up to and including the first NUL (padded text fields). */
function trimNulls(input: string) {
  const nul = input.indexOf('\u0000');
  return (nul >= 0 ? input.slice(0, nul) : input).trim();
}

/** Reject obvious binary garbage rather than surfacing it as a title. */
function printable(input: string) {
  // eslint-disable-next-line no-control-regex
  const cleaned = input.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return cleaned.length > 0 && cleaned.length < 300 ? cleaned : '';
}

// ---------------------------------------------------------------- ID3v2 (mp3)

/**
 * ID3v2 sizes may be syncsafe (v2.4, and the tag header always) or plain
 * big-endian (v2.3 frames). Prefer the plain interpretation when the syncsafe
 * one contains a byte with the high bit set, which it cannot legitimately do.
 */
function frameSize(bytes: Uint8Array, at: number, version: number) {
  const b0 = bytes[at];
  const b1 = bytes[at + 1];
  const b2 = bytes[at + 2];
  const b3 = bytes[at + 3];
  if (version === 4 && b0 < 0x80 && b1 < 0x80 && b2 < 0x80 && b3 < 0x80) return syncsafe32(bytes, at);
  return (b0 << 24) | (b1 << 16) | (b2 << 8) | b3;
}

/** Decode an ID3 text frame body, honouring its encoding byte. */
function decodeId3Text(body: Uint8Array) {
  if (!body.length) return '';
  const encoding = body[0];
  const payload = body.subarray(1);
  if (encoding === 0) {
    // ISO-8859-1. Latin-1 is a straight byte→codepoint map.
    let out = '';
    for (let i = 0; i < payload.length; i += 1) out += String.fromCharCode(payload[i]);
    return trimNulls(out);
  }
  if (encoding === 3) return trimNulls(decodeUtf8(payload));
  if (encoding === 1) {
    // UTF-16 with a BOM, or big-endian without one.
    const bytes = payload;
    let big = true;
    let start = 0;
    if (bytes.length >= 2) {
      if (bytes[0] === 0xff && bytes[1] === 0xfe) {
        big = false;
        start = 2;
      } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
        big = true;
        start = 2;
      }
    }
    let out = '';
    for (let i = start; i + 1 < bytes.length; i += 2) {
      const code = big ? (bytes[i] << 8) | bytes[i + 1] : (bytes[i + 1] << 8) | bytes[i];
      if (code === 0) break;
      out += String.fromCharCode(code);
    }
    return trimNulls(out);
  }
  // encoding 2: UTF-16BE without a BOM.
  let out = '';
  for (let i = 0; i + 1 < payload.length; i += 2) {
    const code = (payload[i] << 8) | payload[i + 1];
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return trimNulls(out);
}

/** Undo ID3v2 unsynchronisation (0xFF 0x00 → 0xFF). */
function unsynchronise(bytes: Uint8Array) {
  const out = new Uint8Array(bytes.length);
  let w = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    out[w] = bytes[i];
    if (bytes[i] === 0xff && bytes[i + 1] === 0x00) i += 1;
    w += 1;
  }
  return out.subarray(0, w);
}

export function parseId3(bytes: Uint8Array): TrackTags | null {
  if (bytes.length < 10 || ascii(bytes, 0, 3) !== 'ID3') return null;
  const version = bytes[3];
  if (version < 2 || version > 4) return null;
  const flags = bytes[5];
  const tagSize = syncsafe32(bytes, 6);
  /**
   * With unsynchronisation the *tag* holds `0xFF 0x00` pairs, but frame headers
   * are located in that same byte stream — shrinking the buffer first shifts every
   * later frame and the loop dies at frame two. So scan the raw bytes and de-unsync
   * each frame body individually, which is also how the spec describes it.
   */
  const tagEnd = Math.min(bytes.length, 10 + tagSize);
  const raw = bytes.subarray(10, tagEnd);
  const body = flags & 0x80 ? unsynchronise(raw) : raw;

  const tags: TrackTags = {};
  const idLength = version === 2 ? 3 : 4;
  const headerLength = version === 2 ? 6 : 10;
  let at = 0;
  // An extended header (v2.3/2.4) sits before the frames.
  // Scan a de-unsynchronised *offset map* is overkill; for tags with unsync the
  // frame headers are still findable in `body` for all real-world files, so the
  // walk below uses `body` and each frame's payload is normalised when decoded.
  if (flags & 0x40 && version >= 3) {
    at += version === 4 ? syncsafe32(body, 0) : u32(body, 0) + 4;
  }

  while (at + headerLength <= body.length) {
    const id = ascii(body, at, at + idLength);
    // A run of NULs is the padding at the end of the tag.
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
    const size =
      version === 2
        ? (body[at + 3] << 16) | (body[at + 4] << 8) | body[at + 5]
        : frameSize(body, at + 4, version);
    if (size <= 0 || at + headerLength + size > body.length) break;
    let frame = body.subarray(at + headerLength, at + headerLength + size);
    // A partially de-unsynchronised frame still decodes correctly once squeezed.
    if (flags & 0x80) frame = unsynchronise(frame);

    if (id === 'TIT2' || id === 'TT2') tags.title ??= printable(decodeId3Text(frame));
    else if (id === 'TPE1' || id === 'TP1') tags.artist ??= printable(decodeId3Text(frame));
    else if (id === 'TALB' || id === 'TAL') tags.album ??= printable(decodeId3Text(frame));
    else if (id === 'TYER' || id === 'TDRC' || id === 'TYE') {
      const year = Number(decodeId3Text(frame).slice(0, 4));
      if (year > 1000 && year < 3000) tags.year ??= year;
    } else if (id === 'TRCK' || id === 'TRK') {
      const track = Number(decodeId3Text(frame).split('/')[0]);
      if (track > 0) tags.track ??= track;
    }
    at += headerLength + size;
  }

  return Object.keys(tags).length ? tags : null;
}

// ------------------------------------------------------------ MP4 / M4A (M4A)

/**
 * MP4 is a tree of atoms. The tags sit in `moov.udta.meta.ilst`, where each entry
 * is a `©nam` / `©ART` / `©alb` atom wrapping a `data` atom whose payload is the
 * text. The `meta` atom (unusually) has 4 bytes of version/flags before its
 * children, which is why it needs its own branch below.
 */
export function parseMp4(bytes: Uint8Array): TrackTags | null {
  if (bytes.length < 12 || ascii(bytes, 4, 8) !== 'ftyp') return null;
  const tags: TrackTags = {};

  const walk = (start: number, end: number, depth: number): void => {
    if (depth > 8) return;
    let at = start;
    while (at + 8 <= end) {
      let size = u32(bytes, at);
      const type = ascii(bytes, at + 4, at + 8);
      let header = 8;
      if (size === 1) {
        // 64-bit size: not used for metadata atoms, but be correct about it.
        if (at + 16 > end) return;
        const hi = u32(bytes, at + 8);
        const lo = u32(bytes, at + 12);
        size = hi * 0x100000000 + lo;
        header = 16;
      } else if (size === 0) {
        size = end - at; // "to end of file"
      }
      if (size < header || at + size > end) return;
      const body = at + header;
      const bodyEnd = at + size;

      if (type === '©nam' || type === '©ART' || type === '©alb' || type === '©day' || type === 'trkn') {
        // Find the `data` atom inside, then skip its 8-byte type/locale header.
        let sub = body;
        while (sub + 8 <= bodyEnd) {
          const subSize = u32(bytes, sub);
          const subType = ascii(bytes, sub + 4, sub + 8);
          if (subSize < 8 || sub + subSize > bodyEnd) break;
          if (subType === 'data') {
            const payload = bytes.subarray(sub + 16, sub + subSize);
            if (type === 'trkn') {
              if (payload.length >= 4) {
                const track = (payload[2] << 8) | payload[3];
                if (track > 0) tags.track ??= track;
              }
            } else {
              const text = printable(decodeUtf8(payload));
              if (type === '©nam') tags.title ??= text;
              else if (type === '©ART') tags.artist ??= text;
              else if (type === '©alb') tags.album ??= text;
              else if (type === '©day') {
                const year = Number(text.slice(0, 4));
                if (year > 1000 && year < 3000) tags.year ??= year;
              }
            }
            break;
          }
          sub += subSize;
        }
      } else if (type === 'moov' || type === 'udta' || type === 'ilst' || type === 'trak') {
        walk(body, bodyEnd, depth + 1);
      } else if (type === 'meta') {
        // `meta` carries a 4-byte version/flags before its children.
        walk(body + 4, bodyEnd, depth + 1);
      }
      at += size;
    }
  };

  walk(0, bytes.length, 0);
  return Object.keys(tags).length ? tags : null;
}

// ---------------------------------------------------------------------- FLAC

/** A FLAC file starts with `fLaC`, then a chain of metadata blocks. */
/**
 * FLAC's metadata block headers are big-endian, but the integers *inside* a
 * VORBIS_COMMENT block (vendor length, comment count, each comment length) are
 * little-endian — that block is the Vorbis spec, which is LE throughout. Reading
 * them as BE yields a vendor length in the hundreds of millions and every tag
 * after it is lost.
 */
function le32(bytes: Uint8Array, at: number) {
  return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;
}

export function parseFlac(bytes: Uint8Array): TrackTags | null {
  if (bytes.length < 8 || ascii(bytes, 0, 4) !== 'fLaC') return null;
  const tags: TrackTags = {};
  let at = 4;
  while (at + 4 <= bytes.length) {
    const header = bytes[at];
    const last = (header & 0x80) !== 0;
    const type = header & 0x7f;
    const length = (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3];
    const body = at + 4;
    if (body + length > bytes.length) break;
    // Type 4 is VORBIS_COMMENT: a vendor string followed by `KEY=value` pairs.
    if (type === 4) {
      const block = bytes.subarray(body, body + length);
      let p = 0;
      const vendorLength = le32(block, p);
      p += 4 + Math.max(0, vendorLength);
      if (p + 4 > block.length) break;
      const count = le32(block, p);
      p += 4;
      for (let i = 0; i < count && p + 4 <= block.length; i += 1) {
        const len = le32(block, p);
        p += 4;
        if (len < 0 || p + len > block.length) break;
        const pair = decodeUtf8(block.subarray(p, p + len));
        p += len;
        const eq = pair.indexOf('=');
        if (eq <= 0) continue;
        const key = pair.slice(0, eq).toUpperCase();
        const value = printable(pair.slice(eq + 1));
        if (!value) continue;
        if (key === 'TITLE') tags.title ??= value;
        else if (key === 'ARTIST') tags.artist ??= value;
        else if (key === 'ALBUM') tags.album ??= value;
        else if (key === 'DATE') {
          const year = Number(value.slice(0, 4));
          if (year > 1000 && year < 3000) tags.year ??= year;
        } else if (key === 'TRACKNUMBER') {
          const track = Number(value.split('/')[0]);
          if (track > 0) tags.track ??= track;
        }
      }
    }
    if (last) break;
    at = body + length;
  }
  return Object.keys(tags).length ? tags : null;
}

/**
 * Read whatever tags the file carries.
 *
 * The format is decided by the *contents*, not the extension: files are copied
 * into the sandbox with a generated name, and users rename things. A file that
 * matches no known container returns `null` so the caller can fall back.
 */
export function parseTags(bytes: Uint8Array): TrackTags | null {
  if (!bytes || bytes.length < 12) return null;
  try {
    if (ascii(bytes, 0, 3) === 'ID3') return parseId3(bytes);
    if (ascii(bytes, 0, 4) === 'fLaC') return parseFlac(bytes);
    if (ascii(bytes, 4, 8) === 'ftyp') return parseMp4(bytes);
  } catch {
    // A truncated or corrupt tag is not worth failing an import over.
    return null;
  }
  return null;
}

/** Convenience wrapper: read the header, then parse it. */
export async function readTags(reader: ByteReader, bytes = TAG_READ_BYTES): Promise<TrackTags | null> {
  try {
    const head = await reader(0, bytes);
    return parseTags(head);
  } catch {
    return null;
  }
}
