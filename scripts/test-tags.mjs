/**
 * Unit tests for the embedded-tag readers.
 *
 * The fixtures are real container bytes (hand-built ID3v2.3/v2.4, MP4 `ilst`,
 * FLAC VORBIS_COMMENT), not mocks: the parsers operate on binary structure, so a
 * mock would only test itself. Every case is a layout that appears in the wild.
 *
 *   node scripts/test-tags.mjs
 */
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const js = ts.transpileModule(readFileSync(join(ROOT, 'lib', 'tags.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const dir = mkdtempSync(join(tmpdir(), 'tags-'));
const file = join(dir, 'tags.mjs');
writeFileSync(file, js);
const { parseTags, parseId3, parseMp4, parseFlac } = await import(`file://${file}`);

// The filename fallback lives in its own module so it can be tested here too.
const filenameJs = ts.transpileModule(readFileSync(join(ROOT, 'lib', 'filename.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const filenameDir = mkdtempSync(join(tmpdir(), 'filename-'));
const filenameFile = join(filenameDir, 'filename.mjs');
writeFileSync(filenameFile, filenameJs);
const { parseTrackName } = await import(`file://${filenameFile}`);

/**
 * `lib/metadata.ts` imports `./filename` and `./tags`, so it is transpiled
 * alongside them into one directory and loaded from there.
 */
const metadataJs = ts.transpileModule(readFileSync(join(ROOT, 'lib', 'metadata.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
// Resolve its relative imports to the already-transpiled copies.
const metaDir = mkdtempSync(join(tmpdir(), 'metadata-'));
writeFileSync(join(metaDir, 'filename.mjs'), filenameJs);
writeFileSync(join(metaDir, 'tags.mjs'), js);
writeFileSync(join(metaDir, 'metadata.mjs'), metadataJs.replace(/from '\.\/filename'/g, "from './filename.mjs'").replace(/from '\.\/tags'/g, "from './tags.mjs'"));
const { resolveIdentity, resolveIdentityFromParts } = await import(`file://${join(metaDir, 'metadata.mjs')}`);

const results = [];
const check = (label, passed, detail) => {
  results.push([label, passed]);
  console.log(`${passed ? '✔' : '✖'} ${label}${detail && !passed ? ` — ${detail}` : ''}`);
};
const eq = (label, actual, expected) =>
  check(label, JSON.stringify(actual) === JSON.stringify(expected), `got ${JSON.stringify(actual)}`);

// ---------------------------------------------------------------- fixture kit

const asciiBytes = (s) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
const latin1Bytes = asciiBytes;
const syncsafe = (n) => Uint8Array.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
const be32 = (n) => Uint8Array.from([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
/** Vorbis comment fields are little-endian, unlike the FLAC block headers. */
const le32 = (n) => Uint8Array.from([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]);
const concat = (...parts) => {
  const len = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(len);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** ID3v2.3 frame: 4-char id, 32-bit size, 2 flag bytes, then the body. */
const id3Frame23 = (id, body) => concat(asciiBytes(id), be32(body.length), Uint8Array.from([0, 0]), body);
/** ID3v2.4 frame uses syncsafe sizes. */
const id3Frame24 = (id, body) => concat(asciiBytes(id), syncsafe(body.length), Uint8Array.from([0, 0]), body);
const latin1Text = (s) => concat(Uint8Array.from([0]), asciiBytes(s));
const utf16Text = (s) => {
  const bom = Uint8Array.from([0xff, 0xfe]);
  const body = new Uint8Array(s.length * 2);
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    body[i * 2] = c & 0xff;
    body[i * 2 + 1] = (c >> 8) & 0xff;
  }
  return concat(Uint8Array.from([1]), bom, body);
};
/** UTF-8 encode properly — `charCodeAt` gives code units, not UTF-8 bytes. */
const utf8Text = (s) => concat(Uint8Array.from([3]), new TextEncoder().encode(s));
const id3Tag = (version, frames, flags = 0) => {
  const body = concat(...frames, new Uint8Array(32));
  return concat(asciiBytes('ID3'), Uint8Array.from([version, 0, flags]), syncsafe(body.length), body);
};

// ------------------------------------------------------------------- ID3v2.3

{
  // The reported bug: "Tum Hi Ho - Arijit Singh.mp3" is Title - Artist, but the
  // filename parser read it the other way round. The tag is unambiguous.
  const tag = id3Tag(3, [id3Frame23('TIT2', latin1Text('Tum Hi Ho')), id3Frame23('TPE1', latin1Text('Arijit Singh')), id3Frame23('TALB', latin1Text('Aashiqui 2'))]);
  eq('ID3v2.3 reads the real title', parseTags(tag), { title: 'Tum Hi Ho', artist: 'Arijit Singh', album: 'Aashiqui 2' });
}

{
  const tag = id3Tag(3, [id3Frame23('TIT2', latin1Text('Song')), id3Frame23('TRCK', latin1Text('7/12')), id3Frame23('TYER', latin1Text('2013'))]);
  const tags = parseTags(tag);
  check('ID3v2.3 reads the track number before the slash', tags.track === 7, `got ${tags.track}`);
  check('ID3v2.3 reads the year', tags.year === 2013, `got ${tags.year}`);
}

{
  // UTF-16 with BOM — what iTunes and most Windows taggers write for non-ASCII.
  const tag = id3Tag(3, [id3Frame23('TIT2', utf16Text('Tum Hi Ho')), id3Frame23('TPE1', utf16Text('Arijit Singh'))]);
  const tags = parseTags(tag);
  check('ID3v2.3 decodes UTF-16 text with a BOM', tags.title === 'Tum Hi Ho', `got ${JSON.stringify(tags.title)}`);
}

{
  // UTF-8 (encoding 3) is a v2.4 feature but taggers write it into v2.3 too.
  const tag = id3Tag(3, [id3Frame23('TIT2', utf8Text('Für Elise')), id3Frame23('TPE1', utf8Text('Beethoven'))]);
  check('ID3 decodes UTF-8 text', parseTags(tag).title === 'Für Elise', `got ${JSON.stringify(parseTags(tag).title)}`);
}

// ------------------------------------------------------------------- ID3v2.4

{
  // v2.4 sizes are syncsafe: a naive big-endian read overshoots and loses frames.
  const title = 'Yellow';
  const tag = id3Tag(4, [id3Frame24('TIT2', utf8Text(title)), id3Frame24('TPE1', utf8Text('Coldplay'))]);
  eq('ID3v2.4 uses syncsafe frame sizes', parseTags(tag), { title: 'Yellow', artist: 'Coldplay' });
}

{
  const tag = id3Tag(4, [id3Frame24('TIT2', utf8Text('Song')), id3Frame24('TDRC', utf8Text('2011-06-24'))]);
  check('ID3v2.4 reads the year from TDRC', parseTags(tag).year === 2011, `got ${parseTags(tag).year}`);
}

// ------------------------------------------------------------------ ID3v2.2

{
  // Three-character frame ids and a 3-byte size.
  const frame = (id, body) => concat(asciiBytes(id), Uint8Array.from([(body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff]), body);
  const tag = id3Tag(2, [frame('TT2', latin1Text('Old School')), frame('TP1', latin1Text('Legacy'))]);
  eq('ID3v2.2 reads 3-character frame ids', parseTags(tag), { title: 'Old School', artist: 'Legacy' });
}

// ---------------------------------------------------------------- robustness

{
  // Padding between frames and truncated files are normal on real filesystems.
  const tag = id3Tag(3, [id3Frame23('TIT2', latin1Text('Only Title'))]);
  check('a tag with padding and no other frames parses', parseTags(tag).title === 'Only Title');
  check('a truncated tag does not throw', parseTags(tag.subarray(0, 20)) !== undefined);
  check('an empty buffer is rejected', parseTags(new Uint8Array(0)) === null);
  check('random bytes are rejected', parseTags(asciiBytes('not an audio file at all')) === null);
}

{
  const tag = id3Tag(3, [id3Frame23('TIT2', latin1Text('   '))]);
  check('a whitespace-only title is dropped rather than shown', !parseTags(tag)?.title);
}

{
  /**
   * Unsynchronisation inserts 0x00 after every 0xFF in the *frame bodies*; the
   * frame headers themselves stay intact (that is what lets a parser find them).
   * A previous fixture unsynchronised the header as well, which no tagger does.
   */
  const body = concat(Uint8Array.from([0]), asciiBytes('A'), Uint8Array.from([0xff, 0x00]), asciiBytes('B'));
  const frame = concat(asciiBytes('TIT2'), be32(body.length), Uint8Array.from([0, 0]), body);
  const payload = concat(frame, new Uint8Array(16));
  const tag = concat(asciiBytes('ID3'), Uint8Array.from([3, 0, 0x80]), syncsafe(payload.length), payload);
  const tags = parseId3(tag);
  check('unsynchronised frame bodies are decoded', tags?.title === 'A\u00ffB', `got ${JSON.stringify(tags?.title)}`);
}

// ----------------------------------------------------------------------- MP4

/** MP4 atom: 4-byte size, 4-char type, body. */
const atom = (type, ...body) => {
  const payload = concat(...body);
  return concat(be32(payload.length + 8), asciiBytes(type), payload);
};
const dataAtom = (text) => atom('data', be32(1), be32(0), asciiBytes(text));

{
  const fileBytes = concat(
    atom('ftyp', asciiBytes('M4A '), be32(0)),
    atom('moov', atom('udta', atom('meta', be32(0), atom('ilst',
      atom('©nam', dataAtom('Blinding Lights')),
      atom('©ART', dataAtom('The Weeknd')),
      atom('©alb', dataAtom('After Hours')),
    )))),
  );
  eq('MP4 reads title/artist/album from the ilst', parseTags(fileBytes), {
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    album: 'After Hours',
  });
}

{
  const fileBytes = concat(
    atom('ftyp', asciiBytes('M4A '), be32(0)),
    atom('moov', atom('udta', atom('meta', be32(0), atom('ilst',
      atom('©nam', dataAtom('Track')),
      atom('©day', dataAtom('2019-11-29')),
      atom('trkn', atom('data', be32(0), be32(0), Uint8Array.from([0, 0, 0, 5, 0, 0, 0, 0]))),
    )))),
  );
  const tags = parseMp4(fileBytes);
  check('MP4 reads the year', tags?.year === 2019, `got ${tags?.year}`);
  check('MP4 reads the track number from trkn', tags?.track === 5, `got ${tags?.track}`);
}

{
  // An MP4 with no tags must return null, not an empty object.
  const fileBytes = concat(atom('ftyp', asciiBytes('M4A '), be32(0)), atom('moov', atom('mvhd', be32(0))));
  check('an untagged MP4 returns null', parseMp4(fileBytes) === null);
}

// ---------------------------------------------------------------------- FLAC

/**
 * A FLAC VORBIS_COMMENT block: big-endian block header, little-endian fields
 * inside (the block reuses the Vorbis comment structure).
 */
const vorbisBlock = (pairs) => {
  const vendor = asciiBytes('reference libFLAC');
  const entries = pairs.map(([k, v]) => {
    const s = new TextEncoder().encode(`${k}=${v}`);
    return concat(le32(s.length), s);
  });
  const body = concat(le32(vendor.length), vendor, le32(pairs.length), ...entries);
  return concat(Uint8Array.from([0x84]), Uint8Array.from([(body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff]), body);
};

{
  const fileBytes = concat(
    asciiBytes('fLaC'),
    vorbisBlock([
      ['TITLE', 'Bohemian Rhapsody'],
      ['ARTIST', 'Queen'],
      ['ALBUM', 'A Night at the Opera'],
      ['DATE', '1975'],
      ['TRACKNUMBER', '11'],
    ]),
  );
  eq('FLAC reads the VORBIS_COMMENT block', parseTags(fileBytes), {
    title: 'Bohemian Rhapsody',
    artist: 'Queen',
    album: 'A Night at the Opera',
    year: 1975,
    track: 11,
  });
}

{
  // A STREAMINFO block (type 0) precedes the comment block on real files.
  const streaminfo = concat(Uint8Array.from([0x00]), Uint8Array.from([0, 0, 34]), new Uint8Array(34));
  const fileBytes = concat(asciiBytes('fLaC'), streaminfo, vorbisBlock([['TITLE', 'Later Block'], ['ARTIST', 'Someone']]));
  check('FLAC walks past earlier metadata blocks', parseFlac(fileBytes)?.title === 'Later Block');
}

{
  check('a FLAC header with no comment block returns null', parseFlac(concat(asciiBytes('fLaC'), new Uint8Array(40))) === null);
}

// ------------------------------------------------------- format sniffing

{
  check('format is decided by content, not extension', parseTags(id3Tag(3, [id3Frame23('TIT2', latin1Text('X'))]))?.title === 'X');
  // WAV/CAF/OGG have no reader; they must fall through cleanly.
  const wav = concat(asciiBytes('RIFF'), be32(1000), asciiBytes('WAVE'));
  check('an unsupported container returns null', parseTags(wav) === null);
}


// ------------------------------------------------- filename fallback (no tags)
//
// Only reached when a file has no readable tags, so it must never *swap* the two
// fields: the title is the line the UI shows large.

const titleArtist = (name) => {
  const r = parseTrackName(name);
  return [r.title, r.artist];
};

check('Artist - Title is read artist-first', JSON.stringify(titleArtist('Coldplay - Yellow.mp3')) === JSON.stringify(['Yellow', 'Coldplay']), JSON.stringify(titleArtist('Coldplay - Yellow.mp3')));
// "A - B" with no context is ambiguous; the folder breaks the tie.
const inFolder = (name, folder) => {
  const r = parseTrackName(name, { folder });
  return [r.title, r.artist];
};
check(
  'an artist folder resolves Title - Artist',
  JSON.stringify(inFolder('Tum Hi Ho - Arijit Singh.mp3', 'Arijit Singh')) === JSON.stringify(['Tum Hi Ho', 'Arijit Singh']),
  JSON.stringify(inFolder('Tum Hi Ho - Arijit Singh.mp3', 'Arijit Singh')),
);
check(
  'an artist folder resolves Artist - Title too',
  JSON.stringify(inFolder('Arijit Singh - Tum Hi Ho.mp3', 'Arijit Singh')) === JSON.stringify(['Tum Hi Ho', 'Arijit Singh']),
  JSON.stringify(inFolder('Arijit Singh - Tum Hi Ho.mp3', 'Arijit Singh')),
);
check(
  'a folder that matches neither side falls back to Artist - Title',
  parseTrackName('Something Entirely - Other Thing.mp3', { folder: 'Downloads' }).title === 'Other Thing',
  parseTrackName('Something Entirely - Other Thing.mp3', { folder: 'Downloads' }).title,
);
check('a featured artist marks that side as the artist', titleArtist('Do It - Drake feat. Rihanna.mp3')[0] === 'Do It', JSON.stringify(titleArtist('Do It - Drake feat. Rihanna.mp3')));
check('a leading track number is stripped', parseTrackName('01 - Song.flac').title === 'Song', parseTrackName('01 - Song.flac').title);
check('a dotted track number is stripped', parseTrackName('03. Song.mp3').title === 'Song', parseTrackName('03. Song.mp3').title);
check('a bare numeric prefix is stripped', parseTrackName('05 Song.mp3').title === 'Song', parseTrackName('05 Song.mp3').title);
check(
  'Artist - Album - NN - Title puts the song in the title',
  parseTrackName('Artist - Album - 05 - Real Song.mp3').title === 'Real Song',
  parseTrackName('Artist - Album - 05 - Real Song.mp3').title,
);
check('underscores become spaces', parseTrackName('some_song_name.mp3').title === 'some song name', parseTrackName('some_song_name.mp3').title);
check('an "(Official Video)" suffix is dropped', parseTrackName('Nirvana - Smells Like Teen Spirit (Official Video).mp3').title === 'Smells Like Teen Spirit', parseTrackName('Nirvana - Smells Like Teen Spirit (Official Video).mp3').title);
check('a single-word file keeps a usable title', parseTrackName('introduction.mp3').title === 'introduction');
check('a numeric-only name still yields a title', parseTrackName('123.mp3').title.length > 0, parseTrackName('123.mp3').title);
check('missing artist becomes Unknown Artist', parseTrackName('JustAName.mp3').artist === 'Unknown Artist');
check('"Various Artists" is treated as the artist, not the title', parseTrackName('VA - Summer Hits.mp3').title === 'Summer Hits', JSON.stringify(parseTrackName('VA - Summer Hits.mp3')));
check('a title is never empty', ['x.mp3', ' - .mp3', '01.mp3'].every((n) => parseTrackName(n).title.length > 0));


// ------------------------------------------- the import naming decision
//
// Both import paths (folder scan and Files picker) go through this now; they had
// drifted apart, so the same file could be named differently depending on how it
// was added.

{
  const tags = { title: 'Real Title', artist: 'Real Artist', album: 'Real Album' };
  const id = resolveIdentityFromParts(tags, 'Artist - Title.mp3', 'Folder');
  check('tags win over the filename', id.title === 'Real Title' && id.artist === 'Real Artist', JSON.stringify(id));
  check('the album comes from the tags when present', id.album === 'Real Album', id.album);
  check('the source is reported as tags', id.source === 'tags', id.source);
}

{
  // The generated sandbox name carries no information; tags must still win.
  const id = resolveIdentityFromParts({ title: 'Survives Rename', artist: 'Someone' }, 'scan-ab12cd34.mp3', 'Music');
  check('a generated sandbox name does not leak into the title', id.title === 'Survives Rename', id.title);
}

{
  const id = resolveIdentityFromParts(null, 'Coldplay - Yellow.mp3', 'Music');
  check('with no tags the filename is used', id.title === 'Yellow' && id.artist === 'Coldplay', JSON.stringify(id));
  check('the source is reported as filename', id.source === 'filename', id.source);
  check('the album falls back to the folder name', id.album === 'Music', id.album);
}

{
  // Partial tags: the missing field is filled, the present one is respected.
  const id = resolveIdentityFromParts({ title: 'From Tag' }, 'Artist - From Name.mp3', 'Folder');
  check('a partial tag keeps the tagged title', id.title === 'From Tag', id.title);
  check('a missing artist is filled from the filename', id.artist === 'Artist', id.artist);
}

{
  const id = resolveIdentityFromParts({ title: '   ' }, 'Some Song.mp3');
  check('a blank tag falls back to the filename', id.title === 'Some Song', JSON.stringify(id.title));
}

{
  check('a title is never empty', resolveIdentityFromParts(null, '.mp3').title.length > 0, resolveIdentityFromParts(null, '.mp3').title);
  check('an artist is never empty', resolveIdentityFromParts(null, 'x.mp3').artist.length > 0);
  check('an album is never empty', resolveIdentityFromParts(null, 'x.mp3').album.length > 0, resolveIdentityFromParts(null, 'x.mp3').album);
}

{
  const id = resolveIdentityFromParts({ year: 1997, track: 4 }, 'X - Y.mp3');
  check('tag year and track are carried through', id.year === 1997 && id.track === 4, JSON.stringify(id));
}

// ------------------------------------------ a failing read is survivable
//
// Reading tags is best effort: a file that cannot be opened for the *name* must
// still be importable under its filename. `readTags` tolerates a corrupt header
// but not a throwing reader, so `resolveIdentity` has to catch.
{
  const throwing = await resolveIdentity({
    fileName: 'Artist - Survives.mp3',
    read: async () => {
      throw new Error('The file could not be opened');
    },
  });
  check('a reader that throws still yields a usable name', throwing.title === 'Survives' && throwing.artist === 'Artist', JSON.stringify(throwing));
  check('a failed tag read falls back to the filename source', throwing.source !== 'tags', throwing.source);
}

{
  // A reader that returns nothing at all (a zero-byte header).
  const empty = await resolveIdentity({ fileName: 'Just A Name.mp3', read: async () => new Uint8Array(0) });
  check('an empty header falls back to the filename', empty.title.length > 0 && empty.source !== 'tags', JSON.stringify(empty));
}

{
  // No reader at all — the synchronous path used by tests and by callers that
  // already know there is no file to inspect.
  const none = await resolveIdentity({ fileName: 'No Reader.mp3' });
  check('omitting the reader skips tag reading entirely', none.title === 'No Reader', none.title);
}

const failed = results.filter(([, ok]) => !ok);
if (failed.length) {
  console.error(`\n✖ ${failed.length} tag check(s) failed\n`);
  process.exit(1);
}
console.log(`\n✔ Tag reader test passed (${results.length} checks)\n`);
