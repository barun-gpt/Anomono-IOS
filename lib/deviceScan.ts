import { Directory, File, Paths } from 'expo-file-system';

/**
 * Device music scanning.
 *
 * ## What iOS actually allows
 *
 * There is **no API** that lets an app walk the whole device filesystem —
 * sandboxing forbids it, and apps cannot read `FileSystem/` roots, other apps'
 * containers, or `Media/` at will. What the platform does offer is a
 * security-scoped folder grant through `UIDocumentPickerViewController`:
 * the user picks a folder (On My iPhone, iCloud Drive, an external drive), and
 * the app may read everything below it, recursively, for as long as it keeps
 * the grant.
 *
 * So "scan the whole device" is implemented as "scan every folder the user has
 * granted, recursively, every launch" — which covers Downloads, Music, Files
 * providers, USB drives and app-shared folders once each is added. A single
 * grant on the Files browser root can cover a lot of ground at once.
 *
 * ## Persistence
 *
 * `Directory.pickDirectoryAsync` returns a directory we can list immediately,
 * but the security-scoped access is not guaranteed across launches for an
 * arbitrary bookmark, so imported files are **copied into the app sandbox**
 * (`persistScannedFile`). That keeps library entries playable offline and makes
 * the library survive both relaunches and a revoked folder grant.
 */

/** Audio containers iOS can decode through AVFoundation. */
export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'wav', 'aiff', 'aif', 'flac', 'ogg', 'opus', 'wma', 'mp4', 'caf', 'alac'];

export function isAudioFile(name: string) {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return false;
  return AUDIO_EXTENSIONS.includes(name.slice(dot + 1).toLowerCase());
}

/** Strip the extension and the usual `Artist - Title` / `01 Title` noise. */
export function parseTrackName(name: string) {
  const rawTitle = name
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_]+/g, ' ')
    // leading track numbers: "01 ", "01. ", "01 - "
    .replace(/^\s*\d{1,3}[\s.\-]+/, '')
    .trim();
  const guessed = rawTitle.split(' - ');
  if (guessed.length > 1) {
    return { artist: guessed[0].trim(), title: guessed.slice(1).join(' - ').trim() };
  }
  return { artist: 'Unknown Artist', title: rawTitle };
}

export interface ScannedFile {
  uri: string;
  name: string;
  size: number;
  /** Stable identity across scans: original path + byte size. */
  fingerprint: string;
}

/**
 * Recursively list audio files below `dir`.
 *
 * Bounded on purpose: a deep tree (a whole music library, an iCloud folder)
 * can hold tens of thousands of entries, and `list()` is synchronous, so a
 * runaway walk would freeze the UI thread. The caps below stop a pathological
 * tree from hanging the app while still covering a normal library.
 */
export function scanDirectory(
  dir: Directory,
  options: { maxFiles?: number; maxDepth?: number } = {},
): ScannedFile[] {
  const maxFiles = options.maxFiles ?? 5000;
  const maxDepth = options.maxDepth ?? 12;
  const found: ScannedFile[] = [];
  const seen = new Set<string>();

  const walk = (current: Directory, depth: number) => {
    if (depth > maxDepth || found.length >= maxFiles) return;
    let entries: (Directory | File)[];
    try {
      entries = current.list();
    } catch {
      // A folder we cannot read (revoked grant, provider offline) is skipped
      // rather than aborting the whole scan.
      return;
    }
    for (const entry of entries) {
      if (found.length >= maxFiles) return;
      // Duck-typed on purpose: `Directory`/`File` subclass native host objects,
      // so `instanceof` is not reliable across the bridge. Only directories
      // expose `list()`, which is exactly the capability the walk needs.
      if (typeof (entry as Directory).list === 'function') {
        walk(entry as Directory, depth + 1);
        continue;
      }
      if (!isAudioFile(entry.name)) continue;
      let size = 0;
      try {
        size = (entry as File).size ?? 0;
      } catch {
        // Security-scoped urls can fail the metadata read while still being
        // readable for copy; a 0 size just weakens the fingerprint, it must
        // not abort the scan.
        size = 0;
      }
      const fingerprint = `${entry.uri}|${size}`;
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      found.push({ uri: entry.uri, name: entry.name, size, fingerprint });
    }
  };

  walk(dir, 0);
  return found;
}

/**
 * Copy a scanned file into the app sandbox so it plays after the folder grant
 * is gone and after a relaunch. Returns the sandbox uri and real byte size.
 */
export async function persistScannedFile(file: File, fingerprint: string) {
  const dir = new Directory(Paths.document, 'imports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  // Fingerprints contain absolute paths with slashes, so hash them into a
  // stable filename rather than embedding the path.
  const hash = fingerprintHash(fingerprint);
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  const target = new File(dir, `scan-${hash}${ext}`);
  if (target.exists) {
    // Already materialised by an earlier scan — reuse it instead of copying
    // the same bytes again on every launch.
    return { uri: target.uri, bytes: target.size ?? 0, reused: true };
  }
  await file.copy(target);
  return { uri: target.uri, bytes: target.size ?? 0, reused: false };
}

/** Small non-cryptographic hash — only needs to be stable and collision-free here. */
export function fingerprintHash(input: string) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = ((h1 ^ c) * 0x01000193) >>> 0;
    h2 = ((h2 + c) * 0x85ebca6b) >>> 0;
  }
  return (h1.toString(36) + h2.toString(36)).slice(0, 20);
}
