/**
 * Filename → title/artist guessing.
 *
 * Kept separate from `deviceScan.ts` because that module imports
 * `expo-file-system` and cannot be loaded in a plain Node test — and this is the
 * part with all the edge cases worth testing.
 */

/**
 * Guess a title and artist from a filename.
 *
 * This is the *fallback*: `lib/tags.ts` reads the real tags first, and only files
 * with no readable tags get here. Even so it has to be honest about the formats
 * that actually occur, because the previous version was not:
 *
 *  • It assumed every `A - B` was `Artist - Title`. Downloads are at least as
 *    often `Title - Artist`, which swapped the two fields — the "custom name or
 *    artist name in the title slot" bug.
 *  • It split on the first separator only, so `Artist - Album - Song` produced the
 *    album name as the title.
 *
 * Rules, in order:
 *  1. `NN - Title` / `NN. Title` — a lone leading number is a track number.
 *  2. `Artist - Title` when there is exactly one separator.
 *  3. `Artist - Album - NN - Title` for the common 4-part scene layout.
 *  4. `Title - Artist` is still ambiguous, so the **longer** part is treated as
 *     the title: song titles are longer than artist names far more often than the
 *     reverse, and the title is the line the UI makes prominent.
 *
 * The title is always what the row shows large, so getting *that* right matters
 * more than getting the artist exactly right.
 */
export function parseTrackName(name: string, context?: { folder?: string }) {
  const withoutExt = name.replace(/\.[a-z0-9]+$/i, '');
  // Underscores and %20 style encodings are common in downloads.
  const cleaned = withoutExt
    .replace(/%20/g, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // A leading number is a track index, not a title. Keep it aside — it is not
  // shown, but it stops "01" becoming the title of a file called "01 Song.mp3".
  let rest = cleaned;
  const leading = rest.match(/^(\d{1,3})\s*[.)\-–]?\s+/);
  if (leading) rest = rest.slice(leading[0].length).trim();
  rest = rest
    .replace(/\s*[\[(]\s*(official\s*(music\s*)?(video|audio)|lyric[s]?\s*video|lyrics?|audio|hd|hq|4k|explicit|clean)\s*[\])]\s*$/i, '')
    .trim();
  if (!rest) rest = cleaned;
  // A name made only of separators/punctuation (".mp3", " - .mp3") leaves nothing
  // to split; fall back to the raw name so every path below has a value.
  if (!rest.trim()) rest = cleaned.trim() || 'Untitled';

  const parts = rest.split(/\s+[-–—]\s+/).map((p) => p.trim()).filter(Boolean);

  /**
   * Remove the trailing marketing noise YouTube rips carry: "(Official Video)",
   * "[Lyrics]", "HD", "HQ". It is done per part because the suffix lands on
   * whichever part holds the title, not necessarily the end of the filename.
   */
  const NOISE = /\s*[\[(](official\s*(music\s*)?(video|audio)|lyric[s]?\s*video|lyrics?|audio|hd|hq|4k|explicit|clean|radio\s*edit|remaster(ed)?(\s*\d{4})?)[\])]\s*$/i;
  /** Every caller funnels through here, so an empty name can never crash it. */
  const clean = (value: string | undefined) =>
    String(value ?? '')
      .replace(NOISE, '')
      // a bare trailing "(…)" that only repeats the artist is handled by the
      // caller; here just tidy the empty brackets the noise strip can leave.
      .replace(/\s*\(\s*\)$/, '')
      .trim();

  if (parts.length === 1) {
    return { artist: 'Unknown Artist', title: clean(rest) };
  }

  // `Artist - Album - 05 - Song`: the numeric part marks where the song starts.
  if (parts.length >= 3) {
    const numericAt = parts.findIndex((p) => /^\d{1,3}$/.test(p));
    if (numericAt > 0 && numericAt < parts.length - 1) {
      return {
        artist: clean(parts[0]),
        title: clean(parts.slice(numericAt + 1).join(' - ')),
      };
    }
  }

  if (parts.length === 2) {
    const [a, b] = parts;
    /**
     * Which side is the song?
     *
     * Length is a bad proxy: "Coldplay - Yellow" would become title="Coldplay".
     * Two cheap signals decide it instead, and only then does length break ties:
     *
     *  1. A side that looks like a person/band — `feat.`, `ft.`, `&`, a comma
     *     list of names, or a leading "The"/"DJ" — is the artist.
     *  2. A side carrying a title-ish shape — parentheses, a question mark, a
     *     colon — is the song.
     *
     * Both orders occur in the wild (`Artist - Title` from taggers,
     * `Title - Artist` from YouTube downloaders), so neither can be assumed.
     */
    const artistish = (value: string) =>
      /\b(feat|ft|featuring|vs)\b/i.test(value) ||
      /\s(&|x|×)\s/i.test(value) ||
      /,/.test(value) ||
      /^(the|dj|mc)\b/i.test(value) ||
      /^various artists$/i.test(value);
    const titleish = (value: string) => /\(|\?|:|!/.test(value);
    const scoreArtist = (value: string) => (artistish(value) ? 10 : 0) - (titleish(value) ? 6 : 0);
    const scoreTitle = (value: string) => (titleish(value) ? 10 : 0) - (artistish(value) ? 6 : 0);

    let title: string;
    let artist: string;
    if (titleish(a) && !titleish(b)) {
      [title, artist] = [a, b];
    } else if (titleish(b) && !titleish(a)) {
      [title, artist] = [b, a];
    } else if (scoreArtist(b) > scoreArtist(a)) {
      [title, artist] = [a, b];
    } else if (scoreArtist(a) > scoreArtist(b)) {
      [title, artist] = [b, a];
    } else if (scoreTitle(a) > scoreTitle(b)) {
      [title, artist] = [a, b];
    } else if (scoreTitle(b) > scoreTitle(a)) {
      [title, artist] = [b, a];
    } else if (/^\d{1,3}$/.test(a)) {
      [title, artist] = [b, a];
    } else if (/^\d{1,3}$/.test(b)) {
      [title, artist] = [a, b];
    } else if (context?.folder) {
      /**
       * Last resort that is actually reliable: the folder a file came from is
       * very often the artist or album name. `Musiq/Arijit Singh - Tum Hi Ho.mp3`
       * or `Arijit Singh/Tum Hi Ho - Arijit Singh.mp3` both resolve from it,
       * whichever side of the separator the artist happens to be on.
       */
      const folder = context.folder.toLowerCase().trim();
      const matches = (value: string) => {
        const v = value.toLowerCase().trim();
        return v.length > 2 && (folder.includes(v) || v.includes(folder));
      };
      if (matches(a) && !matches(b)) [title, artist] = [b, a];
      else if (matches(b) && !matches(a)) [title, artist] = [a, b];
      else [title, artist] = [b, a];
    } else {
      /**
       * Genuinely ambiguous and no context. `Artist - Title` is the convention
       * used by taggers and rippers, so it is the better default: the first part
       * is the artist. A wrong artist is cosmetic; a wrong title is the thing
       * users report as "it shows a custom name instead of the song".
       */
      [title, artist] = [b, a];
    }
    return { artist: clean(artist), title: clean(title) };
  }

  // Three or more unnamed parts: keep the first as the artist and the rest as the
  // title, which at least never drops the distinguishable end of the name.
  const title = clean(parts.length > 1 ? parts.slice(1).join(' - ') : rest);
  return { artist: clean(parts[0]) || 'Unknown Artist', title: title || 'Untitled' };
}
