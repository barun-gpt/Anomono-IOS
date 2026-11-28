import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { LOOPS, loopIndexFor } from './audio';
import type { DownloadEntry, Song } from './types';

const inflight = new Set<string>();

function downloadsDir() {
  const dir = new Directory(Paths.document, 'downloads');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/**
 * "Downloads" used to be a pure progress animation with no bytes behind it, so
 * a "downloaded" song could not actually play offline.
 *
 * The demo catalog's audio ships inside the app bundle, so a genuine offline
 * copy is made by materialising the bundled loop into the app's Documents
 * directory (plus the artwork chunk, when it is already cached locally).
 * Playback then prefers that copy, which means deleting it really frees space.
 */
export async function downloadSong(
  song: Song,
  callbacks: {
    onDone: (entry: DownloadEntry) => void;
    onError: (message: string) => void;
    /** Real progress (0..1) plus the byte counts behind it. */
    onProgress?: (ratio: number, bytesWritten: number, totalBytes: number) => void;
  },
) {
  if (inflight.has(song.id)) return;
  inflight.add(song.id);
  try {
    const dir = downloadsDir();
    // The copied file is always a bundled loop, so the extension is fixed. The
    // song id is sanitised because it can come from an imported filename.
    const safeId = song.id.replace(/[^a-zA-Z0-9._-]/g, '_');
    const target = new File(dir, `${safeId}.wav`);
    if (target.exists) target.delete();

    const asset = Asset.fromModule(LOOPS[loopIndexFor(song)]);
    if (!asset.localUri) await asset.downloadAsync();

    const total = (asset as unknown as { fileSize?: number }).fileSize ?? 0;
    callbacks.onProgress?.(0.02, 0, total);

    // Copy through the filesystem so the entry survives app restarts.
    if (asset.localUri?.startsWith('file://')) {
      const source = new File(asset.localUri);
      await source.copy(target);
      callbacks.onProgress?.(1, target.size ?? total, total);
    } else if (asset.localUri) {
      target.create();
      await target.write(await (await fetch(asset.localUri)).bytes());
      callbacks.onProgress?.(1, target.size ?? total, total);
    } else {
      throw new Error('Audio source unavailable');
    }

    callbacks.onDone({
      id: song.id,
      status: 'downloaded',
      uri: target.uri,
      bytes: target.size ?? 0,
      at: Date.now(),
    });
  } catch (error) {
    callbacks.onError(error instanceof Error ? error.message : 'Unknown error');
  } finally {
    inflight.delete(song.id);
  }
}

export function cancelDownload(id: string) {
  inflight.delete(id);
}

export async function removeLocalFile(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    /* already gone */
  }
}

/** Copy an imported document into the sandbox so it survives relaunches. */
/**
 * Counter appended to imported filenames.
 *
 * `Date.now()` alone was used here, which is identical for every file in a
 * multi-select batch — so importing N files wrote them all to the same path and
 * only the last survived. The suffix makes each copy unique within a batch.
 */
let importSeq = 0;

export async function persistImport(sourceUri: string, name: string) {
  const dir = new Directory(Paths.document, 'imports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const safe = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || 'audio';
  const target = new File(dir, `${Date.now()}-${importSeq++}-${safe}`);
  if (target.exists) target.delete();
  await new File(sourceUri).copy(target);
  return { uri: target.uri, bytes: target.size ?? 0 };
}
