/**
 * Deciding what a track is called.
 *
 * There were two import paths — the folder scan in `player.tsx` and the Files
 * picker in `SyncScreen.tsx` — and each had its own copy of the naming logic.
 * They drifted: the folder scan learned to read tags and the picker did not, so
 * the same file could be named correctly or incorrectly depending on how it was
 * added. This module is the single answer, so that cannot happen again.
 *
 * Priority, and why:
 *
 *  1. **Embedded tags.** Written by whoever produced the file, so they are the
 *     artist's own answer. They also survive the copy into the sandbox, which
 *     renames the file to `scan-<hash>.mp3`.
 *  2. **The filename**, parsed with `parseTrackName` — which needs the folder name
 *     to disambiguate `A - B`.
 *  3. **Placeholders** that are honest ("Unknown Artist") rather than wrong.
 */

import { parseTrackName } from './filename';
import { readTags, type ByteReader, type TrackTags } from './tags';

export interface TrackIdentity {
  title: string;
  artist: string;
  album: string;
  year?: number;
  track?: number;
  /** Where the values came from — useful in logs and for a "fix name" UI later. */
  source: 'tags' | 'filename' | 'fallback';
}

export interface ResolveOptions {
  /** Filename as it existed in the user's folder. */
  fileName: string;
  /** Folder name, used to disambiguate `A - B` filenames. */
  folderName?: string;
  /** Reads bytes from the copied file; omit to skip tag reading. */
  read?: ByteReader;
  /** Shown when neither tags nor the filename yield a title. */
  fallbackTitle?: string;
}

/** Turn raw tags into a complete identity, filling gaps from the filename. */
export function resolveIdentityFromParts(
  tags: TrackTags | null,
  fileName: string,
  folderName?: string,
  fallbackTitle?: string,
): TrackIdentity {
  const fromName = parseTrackName(fileName, { folder: folderName });
  const tagTitle = tags?.title?.trim() ?? '';
  const tagArtist = tags?.artist?.trim() ?? '';
  const tagAlbum = tags?.album?.trim() ?? '';

  // A tag that merely repeats the filename is not more information than the
  // filename, but it is not wrong either — prefer it, since its capitalisation
  // and spacing are usually the ones the artist chose.
  const title = tagTitle || fromName.title || fallbackTitle || fileName;
  const artist = tagArtist || fromName.artist || 'Unknown Artist';
  const album = tagAlbum || folderName || 'Unknown Album';

  const source: TrackIdentity['source'] = tagTitle || tagArtist ? 'tags' : fromName.artist !== 'Unknown Artist' ? 'filename' : 'fallback';

  return {
    title: title.trim() || 'Untitled',
    artist,
    album,
    year: tags?.year,
    track: tags?.track,
    source,
  };
}

/** Read whatever metadata is available and return the final naming decision. */
export async function resolveIdentity(options: ResolveOptions): Promise<TrackIdentity> {
  const { fileName, folderName, read, fallbackTitle } = options;
  /**
   * A tag read is best effort, and that has to be enforced here rather than
   * assumed.
   *
   * `readTags` handles a malformed *header*, but not a failing read: a file the
   * sandbox copy could not open (permissions, a file removed between the copy
   * and the read, an iCloud item not yet downloaded) rejects. Letting that
   * escape would abort the whole import because the *name* could not be read,
   * throwing away a file that may well be perfectly playable. On any failure the
   * filename is used, which is exactly what the user expects.
   */
  let tags: TrackTags | null = null;
  if (read) {
    try {
      tags = await readTags(read);
    } catch {
      tags = null;
    }
  }
  return resolveIdentityFromParts(tags, fileName, folderName, fallbackTitle);
}
