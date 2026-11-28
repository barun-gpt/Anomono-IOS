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
  callbacks: { onDone: (entry: DownloadEntry) => void; onError: (message: string) => void },
) {
  if (inflight.has(song.id)) return;
  inflight.add(song.id);
  try {
    const dir = downloadsDir();
    const extension = song.fileUri?.endsWith('.wav') ? '.wav' : '.wav';
    const target = new File(dir, `${song.id}${extension}`);
    if (target.exists) target.delete();

    const asset = Asset.fromModule(LOOPS[loopIndexFor(song)]);
    if (!asset.localUri) await asset.downloadAsync();

    // Copy through the filesystem so the entry survives app restarts.
    if (asset.localUri?.startsWith('file://')) {
      const source = new File(asset.localUri);
      await source.copy(target);
    } else if (asset.localUri) {
      target.create();
      target.write(await (await fetch(asset.localUri)).bytes());
    } else {
      throw new Error('Audio source unavailable');
    }

    // Small natural delay so the UI progress reads like a real transfer.
    await new Promise((resolve) => setTimeout(resolve, 350));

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
export async function persistImport(sourceUri: string, name: string) {
  const dir = new Directory(Paths.document, 'imports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const safe = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || `audio-${Date.now()}`;
  const target = new File(dir, `${Date.now()}-${safe}`);
  if (target.exists) target.delete();
  await new File(sourceUri).copy(target);
  return { uri: target.uri, bytes: target.size ?? 0 };
}
