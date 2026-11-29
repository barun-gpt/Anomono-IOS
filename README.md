# Anomono — Music, in the round

A design-faithful iOS music player built with Expo SDK 57 / React Native 0.86:
glass chrome, arch-shaped artwork, a curved double-arc scrubber, themes, a
screen-off bedside mode, playlists, an equalizer and lyrics.

<p>
  <em>Expo SDK 57 · React Native 0.86 · TypeScript · Expo Router-free (React Navigation native stack)</em>
</p>

---

## Running it

```bash
npm install            # or: npm ci
npm run ios            # Expo dev server + iOS simulator
npm run web            # browser preview
```

Checks:

```bash
npm run typecheck      # tsc --noEmit
npm run check          # typecheck + web build + boot smoke test + interaction test
```

## Getting an installable `.ipa`

**A real build now exists.** GitHub Actions produces
`Anomono-unsigned-ipa` (16 MB) — a genuine device build with the Release JS
bundle baked in. Download it from the run's **Artifacts** section, then sideload
it (AltStore / Sideloadly re-sign it with your free Apple ID). iOS will not
install it unsigned, which is the one step no automated build can do without
your Apple credentials.

There are also three routes that build it yourself — pick the one that matches
your Apple setup.

### 1. EAS Build (recommended, needs a free Expo account)

```bash
npx eas-cli@latest login
npx eas-cli@latest build --platform ios --profile preview
```

`eas.json` is configured with a `preview` profile (`distribution: internal`) that
produces an ad-hoc installable `.ipa`. If your Apple Developer account is not
connected yet, EAS will offer to register your iPhone's UDID
(`eas device:create`) and generate the provisioning profile for you. Download
the finished artefact from the build page and install it with Apple Configurator
or by opening the install link on the iPhone.

### 2. GitHub Actions (no Expo account, no Apple account)

Two workflows ship with the repo:

* **Checks** (`.github/workflows/checks.yml`) runs on every push/PR on Linux:
  typecheck → iOS JS bundle → web bundle → boot test → UI interaction test →
  native iOS project export. Its artifacts are
  `ios-js-bundle` and `ios-native-project` (a pre-generated `ios/` Xcode
  project — just run `pod install` and open `Anomono.xcworkspace`).
* **iOS build** (`.github/workflows/ios-build.yml`) is a manual
  (`workflow_dispatch`) macOS build. It runs `scripts/patch-ios-bundle.mjs`
  after prebuild, which bakes the Release JS bundle into the app and removes
  the Metro build phase — so the resulting `.ipa` launches on its own, with no
  dev server or Wi-Fi. It produces:

| Artifact | What it is | How to install |
| --- | --- | --- |
| `Anomono-simulator.zip` | Unsigned Release build for the iOS Simulator | Unzip, drag `Anomono.app` onto a booted simulator (Xcode ▸ Open Developer Tool ▸ Simulator) |
| `Anomono-unsigned-ipa` | Unsigned device `.ipa` (`Payload/Anomono.app`) | Sign & install with **AltStore**, **Sideloadly**, **TrollStore** (on supported iOS) or Xcode |

Start it from the repository's **Actions ▸ iOS build ▸ Run workflow** page.

> A signed `.ipa` cannot be produced without *someone's* Apple credentials —
> Apple's code-signing chain requires it. The two credential-free artifacts
> above are the maximum that can be built automatically, and both are ready to
> sign-and-install with AltStore/Sideloadly.

An unsigned `.ipa` cannot be installed by tapping it in Safari — iOS requires a
signature. AltStore/Sideloadly re-sign it with your free Apple ID (7-day
certificate) or a paid developer certificate.

### 3. Local Xcode build (Mac required)

```bash
npx expo prebuild --platform ios
open ios/Anomono.xcworkspace
# Select your team in Signing & Capabilities, plug in your iPhone, Run
```

`npm run build:ios` / `npm run build:ios:sim` wrap the EAS routes above.

> The bundle identifier is `com.barun.anomono`. Change it in `app.json`
> (`ios.bundleIdentifier`) if it collides with an identifier already registered
> to your Apple team.

---

## Why the demo songs make sound

The catalog is demo data, so the app ships **six royalty-free loops** generated
procedurally by `scripts/generate-audio.mjs` (15 s each, 22.05 kHz mono WAV,
~650 KB apiece). `lib/audio.ts` maps every catalog album to a loop and
`lib/audioEngine.ts` keeps a wall-clock position for each (fictional) song
length while the native player loops the loop. Result: play, pause, seek,
±15 s, speed, volume, lock-screen controls and auto-advance all operate on real
audio, and the progress bar spans the real song duration.

You can add your own audio (MP3, M4A, WAV, FLAC, …) from
**Sync → Import from Files**; imported files are copied into the app sandbox and
play through the same engine. Downloads also persist a real offline copy.

---

## Bugs fixed in this pass

Every file and line was reviewed. The following were real defects:

### Fatal

1. **App crashed on launch.** `ChromeProvider` (which renders `<Toast />`,
   `<ScreenOff />` and five modals) was a *direct child* of `Stack.Navigator`.
   React Navigation throws *“A navigator can only contain 'Screen', 'Group' or
   'React.Fragment' as its direct children”*. The provider now wraps the
   navigator (`App.tsx`).
2. **`useNavigation()` outside a navigator.** The overflow menu and the shared
   `StackHeader` called `useNavigation()` during render while mounted above the
   `NavigationContainer`, which throws *“Couldn't find a navigation object”*.
   Navigation is now resolved lazily on press.
3. **No audio at all.** Nothing ever played: `isPlaying` was a 100 ms timer.
   Added `expo-audio`, a real engine, bundled loops, background-audio config,
   lock-screen metadata and audio-session setup.
4. **`react-native-worklets` missing.** Reanimated 4 requires it as a peer;
   Metro failed with *“Unable to resolve module react-native-worklets”*.

### Broken UI

5. **Literal `\u00b7` / `\u2026` / `\u2665` in 18 places** rendered as visible
   “u00b7”, “u2026” text across Tracks, Now Playing, Downloads, Sync, the mini
   player and the screen-off display. Replaced with real characters.
6. **All 18 Inter font weights (≈6 MB) were bundled** even though four are used.
   Each weight is now imported from its own subpath (bundle shrank by ~4.7 MB).
7. **Downloads screen showed 4 MB of fake data** from `mbFor()` (a fabricated
   bytes-per-minute estimate). It now reports the size of real downloaded files.
8. **“Recently played” tile** built its queue from a pre-`useState` snapshot
   (`player.recents`), so it could contain songs that were not in the tapped
   list. It now uses the rendered list.
9. **Now Playing could show a stale position** after relaunch (persisted
   position restored without a matching player). Playback now always resumes at
   a valid position and the queue is validated (`find` instead of trusting ids).
10. **Screen Off showed `now - at` timestamps built with
    `toLocaleTimeString([], …)`**, which is inconsistent on Hermes. Replaced
    with a fixed 24-hour formatter (`clockLabel` / `timeLabel`).
11. **Deleting a user playlist** used to be a single unguarded tap → now a
    destructive confirmation, and the action is back in the UI (it had been lost
    in a previous edit).
12. **Playback Speed** did not exist despite a “Crossfade/EQ” indicator row;
    added a 0.8×–2× sheet wired to the real player.

### Logic

13. **Sleep timer double-countdown.** A minutes-based timer was evaluated in the
    100 ms tick *and* effectively re-armed on every sleep-state change. Now one
    owner stops playback and clears the timer.
14. **Queue shuffle lost `indexRef`.** Turning shuffle on reordered `queue` but
    not the ref, so “next” jumped to a different song than the UI showed.
15. **Repeat-one replayed the previous audio position** instead of restarting
    the track (`setPlayerSource(..., true)`).
16. **`toggle()` marked “Playing …” twice / pushed duplicate activity rows.**
17. **`loadQueue` reset shuffle without clearing the restore order**, so
    “unshuffle” could restore an unrelated queue.
18. **Auto-sync re-ran on every launch** because the guard read a ref that had
    not been hydrated yet. The guard now checks the hydrated library.
19. **Persistence had no validation** — a corrupted `AsyncStorage` entry could
    crash hydration (`userPlaylists` non-array, `eqGains` wrong length, …).
    Every field is validated and sanitised.
20. **`hydratedRef` was set in a mount effect** that could run before hydration
    finished, letting an empty snapshot overwrite a good save file.
21. **Search results were unordered**; now ranked by title → artist matches.
22. **Online “Global Chart” Play** navigated to an empty Now Playing when the
    chart resolved to nothing; now guarded with a toast.
23. **`StackHeader` back button** crashed when there was no history (deep link,
    restored state); now checks `canGoBack()`.
24. **`DownloadsScreen` never surfaced download failures** — the new download
    manager reports real success/failure and the screen lists both.
25. **Download progress was fake.** A 100 ms timer walked a percentage to 95%
    regardless of any I/O. It is now driven by the actual file copy, and the
    store no longer invents a value of its own.
26. **The seek/volume slider did not follow your finger.** Its thumb read the
    playback position, which only updates 10×/s, so it snapped back mid-drag.
    It now tracks the drag and commits on release; it is also a VoiceOver
    "adjustable" control instead of an unlabelled view.
27. **"Crossfade" and "Play with screen off" were decorative switches** with no
    code behind them. Crossfade now fades the tail of a track and ramps the next
    one in; the screen-off switch now controls background playback.
28. **`package-lock.json` was out of sync**, so `npm ci` (and therefore any CI)
    failed on a clean checkout. Regenerated and verified from a fresh clone.
29. **The generated `.ipa` would have launched to a red screen.** Expo's
    prebuild project runs Metro in the Release build phase, and an unsigned
    archive built elsewhere has no JS. `scripts/patch-ios-bundle.mjs` embeds the
    bundle and removes the phase (verified against a real prebuild).
30. **EQ copy claimed a double-tap** that was never implemented; the label
    control now resets the band with a proper accessibility label, and the web
    build states that its EQ is preview-only.
31. **The "Output" picker was fake** — tapping AirPods flashed "Playing on
    AirPods Pro" and changed nothing (iOS owns routing; apps cannot pick a
    device). It is now an honest indicator with instructions for Control
    Center's AirPlay picker.
32. **Sync promised to watch Music, Chrome, WhatsApp and Telegram folders.**
    iOS sandboxing makes that impossible, and the "scan" only walked a bundled
    demo catalog. Copy now says exactly that, and the Files import button is on
    the same row so the real path is one tap away.
33. **`app.json` requested microphone and Apple Music access** for features the
    app does not have — an App Review rejection and a surprising prompt. Both
    usage strings are gone; `expo-audio`'s microphone permission is disabled.
34. **The native splash disappeared before the JS bundle painted**, leaving a
    plain colour flash. Splash is now held with `expo-splash-screen` until the
    first frame is ready.
35. **Tapping the tab you are already on did nothing.** iOS apps scroll that
    tab's list back to the top; all three tabs now do.
36. **Removing the *currently playing* track from the queue never reloaded the
    audio** — the guard compared against the already-updated index. It now
    advances to the next track properly.
37. **Queue edits corrupted shuffle.** Adding, removing or reordering while
    shuffled left the "restore order" stale, so turning shuffle off could bring
    back deleted songs or drop newly added ones. All queue mutations now keep
    both orders in sync.
38. **Clearing the queue kept the audio loop playing** with no mini player to
    stop it. It now pauses the engine and clears lock-screen controls.
39. **"Add songs" let you select songs already in the playlist**, so an "Add 3"
    button could add nothing. Those rows are now disabled and labelled.
40. **Copy still promised to read Chrome, WhatsApp and Telegram folders** in six
    more places after the sync rewrite, and the search placeholder advertised
    "Chrome finds". All rewritten to describe what the app actually does.
41. **The tab bar used `accessibilityRole="tab"` with no label or tablist**, so
    VoiceOver announced three unnamed controls. Now labelled buttons inside a
    tablist, with a hint on the active one.
42. **The back arrow could become a dead end** when a screen was restored
    without history; it now falls back to the main shell.
43. **A minutes-based sleep timer vanished on relaunch** — the deadline was
    never persisted, so the app either forgot it or, worse, the countdown was
    re-armed from scratch. The deadline is now stored and the remaining time is
    restored after a cold start.
44. **Lock-screen and headphone play/pause desynced the whole player.** The UI
    kept showing "playing" while native audio had stopped, and the wall-clock
    progress bar kept running. `expo-audio` has no remote-command callback, so
    the engine now watches `playbackStatusUpdate` for transitions it did not
    issue and mirrors them back into the UI.
45. **Imported songs requested artwork at an empty URI.** `source={{ uri: '' }}`
    fires a failing image request per row (and a stray page request on web);
    covers now render the gradient fallback when there is no artwork.
46. **`components/PlayerArt.tsx` was 203 lines of dead code** (an older circular
    seek control never imported by any screen). Deleted.
47. **Haptics only ever tapped.** Downloads and imports now give a success
    haptic, which is how iOS confirms a completed save.
48. **Every navigating row in the overflow menu was dead.** The overlays render
    above the navigator, so the `NavigationContext` they read was always null:
    Downloads, Equalizer, Sync, Add-to-Playlist, Go to Album and Sort Tracks all
    silently did nothing. Replaced with React Navigation's
    `createNavigationContainerRef`, and `npm run e2e` now asserts that tapping
    Equalizer really changes the screen.
49. **Removing an imported song never deleted its file**, so every import left an
    orphan in `Documents/imports` forever. Removal now reclaims the bytes and
    also drops the song from favourites.
50. **Imported songs disappeared from the queue after a relaunch** — the restored
    queue was resolved against the static catalog only. It now includes imported
    tracks, via one shared `importedToSong` helper that replaced four copies.
51. **The iOS build was impossible for two separate reasons.** `pod install`
    failed because `react-native-reanimated ^4.7.1` resolved to `4.8.0`
    (needs RN 0.87+; project is on 0.86.3), and even after that `xcodebuild`
    died with `Could not resolve package dependencies` because
    `expo-modules-jsi` needs the **Swift 6.2** toolchain (the `macos-15` runner
    ships 6.1). Both are fixed: native modules are pinned to Expo SDK 57's
    versions and the macOS jobs run on `macos-26`.
52. **`pod install` could not run at all.** `react-native-reanimated` was declared
    as `^4.7.1`, which resolved to `4.8.0` — that release requires React Native
    0.87+ and worklets 0.14, while this project is on RN 0.86.3. Its Podfile
    assertion failed, so no iOS build could ever succeed. `screens`,
    `gesture-handler` and `safe-area-context` had also drifted past the SDK.
    Every native module is now pinned to the version Expo SDK 57 ships with
    (`reanimated 4.5.1`, `worklets 0.10.1`).

53. **Imported songs played demo audio under their own name.** Two separate
    bugs stacked into the worst possible symptom. `loadQueue` called
    `setPlayerSource(0)`, so tapping any row of a list loaded and played the
    *first* track of that list — the header showed the song you tapped while a
    different one was audible. And `AudioEngine.toNativeSource` silently
    substituted `LOOPS[0]` for any uri it did not recognise, so an imported
    file's `file://` path fell through to bundled demo audio. The engine now
    returns `null` for an unplayable source and reports it (never substitutes),
    and `asset:<n>` addressing keeps the demo loops reachable only for the
    Online catalog. `scripts/e2e-imported.mjs` locks both in.
54. **The demo library appeared in Tracks.** The library was `LOCAL_SONGS`
    (the bundled catalog) filtered by a fake `syncedIds` list, so 32 demo songs
    sat beside real imports with no way to tell them apart. The demo catalog
    and its playlists are deleted; the local library is now exactly the files
    the user imported. The five `s-*` demo playlists and the `s-badguy`
    artwork fallbacks went with it.
55. **"Sync" never touched the device.** `startSync` walked a hardcoded
    Music/Chrome/WhatsApp list, slept 220 ms per "folder", and added demo songs
    — it could not have found a user's file. It now uses
    `Directory.pickDirectoryAsync` (a real iOS security-scoped folder grant),
    walks the tree recursively with `Directory.list()`, skips already-imported
    files by fingerprint, and copies each song into the sandbox so it plays
    after a relaunch. Auto-sync re-runs it on every launch.
56. **Multi-select could not select everything or exit.** The bar only offered
    per-row deselection and a "Done" pill; there was no select-all, no explicit
    ✕, and only three inline actions. It now has select-all/deselect-all, a ✕
    that exits selection, and a ⋯ sheet with favourite, playlist, download,
    queue and delete (with confirmation).

57. **The seek bar restarted the song instead of scrubbing.** Imported tracks
    are queued with a placeholder `duration: 1` until AVFoundation reports the
    real length. `NowPlayingScreen` computed `ratio = pos / song.duration`,
    `AudioEngine.seekTo` clamped to `trackDuration` (that same 1), and
    `player.seekTo` clamped to the queue entry's `duration`. So every drag
    resolved to `Math.min(1, x)` — about zero seconds — and the track restarted
    while the thumb stayed pinned at the left. Three fixes: the engine now
    reports a late-arriving native duration to the UI (one extra tick), the UI
    prefers that measured length, and the clamp moved into `lib/seek.ts` where
    it is unit-tested (`scripts/test-seek.mjs`). The slider also no longer jumps
    when a finger merely lands on it, holds the responder through a drag, and
    has a 44pt touch height.
58. **Song rows rendered the album prominently and the title small.** `SongRow`
    now leads with the title and puts `artist · album` underneath; the previous
    order made every list read backwards. Trailing controls were also overlapping
    long titles: the meta column is now a fixed 44pt slot plus the duration, with
    `minWidth: 0` on the text so a long title truncates instead of pushing.
59. **The ⋯ menu was on every screen and mixed unrelated actions.** It was
    hardcoded into `StackHeader`, duplicated inside Now Playing, and changed its
    contents based on whatever happened to be playing. Now: the app-wide menu is
    navigation only (Import local music, Settings, Themes, Playback), the player
    has its own per-song ⋯ (favourite, repeat, lyrics, speed, EQ, sleep timer,
    queue, playlist, share), and `StackHeader` renders a menu only when a screen
    asks for one.
60. **The Online Music tab was wrong for a local player.** Replaced with Library:
    All Songs, Albums, Artists, Playlists, Favourites and Folders, each a real
    destination. The demo catalogue and its playlists are deleted outright, and
    "Sort by" moved out of the menu onto the Tracks screen as a labelled
    dropdown.

61. **Every song read 0:00.** Imported tracks are stored with `duration: 0`
    because a folder walk copies files rather than decoding them, and nothing
    ever filled the value in. `lib/durations.ts` now measures each file once (with
    its own scratch player, so probing never interrupts playback), writes the
    length onto the track and persists it with the library. A file that cannot be
    measured yet is retried rather than cached as zero, and rows show `--:--`
    instead of a confident, wrong `0:00`.
62. **Two now-playing cards on Tracks.** The compact strip at the top of the list
    duplicated the floating mini player below it; the strip is gone.
63. **The Library was a grid of square tiles with a count on each.** It is now a
    single column of text rows with hairline separators, as in the iOS Music app.
    Counts, the "Recently added" rail and the logo eyebrow row above every title
    are gone: the destinations state their own contents.
64. **Switching tabs fired a gradient bar across the whole screen.** Deleted.
65. **The player had three controls for two ideas** — a Shuffle toggle in the
    transport row plus separate "1 song" and "All" repeat buttons above the seek
    bar. One button to the left of the seek bar now cycles
    shuffle → repeat one → repeat all → off.
66. **The glass was not adjustable.** Settings → Glass now exposes transparency,
    blur radius and how strongly the accent tints the active tab, with a live
    preview and a reset. The values feed every frosted surface.
67. **The active-tab tint did nothing for hex accents.** `tintOver` only parsed
    `rgba(…)`, and theme accents are hex, so it returned the base colour
    unchanged. Colour helpers now parse both, and are unit-tested
    (`scripts/test-colour.mjs`) — the failure was invisible to a UI test.
68. **The seek bar had no accessibility value on web.** react-native-web ignores
    the nested `accessibilityValue` object iOS reads; the slider now also sets the
    flat `accessibilityValueNow/Min/Max` props, so it is exposed as an adjustable
    control with a position.

69. **Playback did not resume where the user left off.** The saved position was
    being written to storage every few seconds but then *deliberately* reset to
    `0` on hydrate, to avoid restoring a stale value. Relaunching therefore always
    restarted the track from the top. The position is now restored (clamped
    against the known length) and seeked once the file's duration is known,
    because a seek issued before the native player has loaded is silently
    dropped — which is why a naive fix looked like it worked and then didn't.
    The position is also saved when the app leaves the foreground: the periodic
    save ran every 5 s, so pausing and closing straight away could lose the
    position entirely.
70. **"Sometimes there is no sound."** The audio session was configured once at
    startup and never touched again. Nothing re-activated it before `play()`,
    nothing recovered from an interruption or a return to the foreground, and a
    `setAudioModeAsync` racing the first tap could leave the player attached to a
    dead session. Sessions are now a small state machine
    (`lib/audioSession.ts`): mode is applied *before* activation, activation is
    retried with backoff, commands are serialised so `/play → pause → play/`
    cannot interleave, and failures surface as an error instead of silence. A
    watchdog in the engine (`play()` is fire-and-forget and its failure was
    swallowed) now notices when a "playing" real file is not advancing and
    re-issues the command, bounded to three attempts.
71. **The back-swipe did not work everywhere.** The swipe worked only from a
    narrow strip at the left edge, the Now Playing screen had no dismiss gesture
    at all (it was a `fullScreenModal`, which disables it), and there was no way
    back to a previous *tab*. Now every pushed screen swipes from anywhere on the
    card, the player is a modal that dismisses downward, and MainShell keeps a tab
    history so a swipe-right returns to the tab the user came from (with the
    Android back button matching).
72. **The play-mode button crowded the scrub target.** The cycle button sat to the
    left of the seek bar, shrinking the one control users hit most precisely. It
    now mirrors the queue button at the opposite end of the transport row, and the
    seek bar spans the full width.
73. **In-app messages could not be dismissed.** The toast was
    `pointerEvents="none"` with a fixed lifetime, so a banner could sit over the
    UI and be ignored until it expired. It now behaves like an iOS notification:
    swipe up (or tap) to dismiss, the auto-hide timer pauses while a finger is on
    it, and a message arriving during an exit is not swallowed by the old timer.
74. **Rows showed a custom or file name instead of the song.** The filename was
    being used as the title, and both import paths had their own copy of the
    naming logic — so the same file was named one way when picked individually and
    another when its folder was synced. Embedded metadata is now read from the
    file header (ID3v2, ID3v1, Vorbis/FLAC, MP4 atoms — `lib/tags.ts`), and one
    resolver (`lib/metadata.ts`) decides title, artist, album and year:
    tags → filename → folder → "Unknown Artist". The song name is the primary line
    at 17 pt with artist/album beneath at 13 pt, per Apple Music.
75. **The album view listed songs alphabetically.** A record's tracks were sorted
    by title, scrambling them; all songs also claimed a release year of "the year
    you imported them". Track numbers from tags now order albums, and the year is
    the song's own (0 when the file states none).
76. **A corrupt saved library could brick the app.** The persisted blob is
    rewritten every few seconds, so a kill mid-write leaves a partial object.
    Stored imports are now rebuilt field by field (a missing title becomes
    "Untitled", a non-numeric duration becomes 0), unidentifiable entries are
    dropped, and the boot splash gained a deadline — previously a hydration that
    never settled left the user on a logo with no way past it.
77. **An `.mp3` with no name crashed the parser.** A filename made only of
    punctuation produced an empty part list, and `clean(undefined)` threw. Every
    exit from the parser now guarantees a non-empty title and artist.
78. **Skipping past the end of a track showed a time that did not exist.** ±15 s
    added the delta to the stored position unconditionally, while the engine
    clamped its own seek at the file's length — so "+15" in the last few seconds
    displayed a position past the end, and the two positions then drifted further
    apart with every press. The engine now places the playhead first and the
    stored position copies what it actually did.
79. **The finished track's bar sat near the start.** When playback ended the
    readout was pinned at the *stored* duration, which for an imported file is a
    placeholder that only becomes real once the engine measures it. It now parks
    at the measured length.
80. **Skipping between tracks kept the previous track's length.** The engine only
    reports a duration a tick or two after loading, and nothing cleared the old
    value — so skipping from a long song to a short one showed the short one as
    nearly as long as the last, with a bar that barely moved. Loading a new
    source now clears it, and the screen falls back while it is unknown.
81. **A file that could not be read for tags could not be imported at all.**
    `readTags` tolerated a corrupt header but a throwing read still propagated out
    of the import, discarding a file that might play perfectly. The resolver now
    treats a failed read as "no tags" and names the track from its filename.
82. **The playlist handoff preview seeked to the wrong place.** It aimed for
    "four seconds before the end" of a duration that is a placeholder until the
    file is measured, so `1 - 4` clamped to 0 and it previewed the opening instead
    of the ending.

83. **"Music is playing but there is no sound" — every track, from build 24.**
    The real cause was not the session configuration. expo-audio's native
    `pause()` ends with:

    ```swift
    player.ref.pause()
    if !player.keepAudioSessionActive { deactivateSession() }
    ```

    and `deactivateSession()` is **asynchronous** — it sleeps 100 ms, then checks
    whether any player is playing and, if not, deactivates the single shared
    `AVAudioSession`. The duration probe (which measures the length of every
    unmeasured import on launch) finished by calling `pause()`, and it was created
    without `keepAudioSessionActive`. Its delayed check landed one tick after the
    user tapped play, while the real player was still in its buffering window —
    `timeControlStatus` is `.waitingToPlay`, not `.playing` — so it saw "nothing is
    playing" and tore the session down underneath a track that was already
    running. The file kept advancing and the UI kept ticking; the mute switch then
    gated a `.playback` session that had been deactivated. Hence: always silent,
    on every track, while everything looked fine.

    The probe now keeps the session alive, and it is not paused at all while
    music is sounding. Every player the engine creates is checked by a test that
    fails if any of them could deactivate the session.
84. **A stalled player could not recover the session.** Re-issuing `play()` is
    useless when the session itself is dead — the command is accepted and
    produces nothing. The engine now asks its owner to re-activate after a
    refused attempt, the session re-applies the mode on *every* retry (not just
    the first, which retried a request already known to be invalid), and
    `setActive` has a per-attempt ceiling so a system that never calls back can
    no longer block playback forever.
85. **Activation was fire-and-forget.** `toggle()` and `goIndex()` started the
    session and called `play()` in the same tick, so the very thing the session
    work was meant to prevent could still happen: play issued into a session that
    had not finished activating. Play now follows activation, bounded, and a
    failure is shown instead of swallowed. Concurrent taps share one activation
    rather than queueing a fresh `setActive` each.
86. **Silence had no cure inside the app.** The only fix was to force-quit. The
    audio error is now tappable to rebuild the session, and Settings → Playback →
    **Restart audio** does the same thing without losing the queue. Every exit
    from that action says something — the first version returned silently on an
    idle queue, which reads exactly like a failure.

## Features added

- **Real playback engine** (play/pause/seek/±15 s/speed/volume) with
  background audio, lock-screen metadata and interruption handling.
- **Library tab**: Songs, Playlists, Artists, Albums, Favourites and Folders.
- **Glass controls** in Settings: transparency, blur and active-tab tint.
- **Visible "Sort by"** on the Tracks screen (recent / title / artist / album).
- **Per-song ⋯ menu** on the player with everything about that track.
- **Device folder sync.** Grant a folder through the iOS picker; Anomono walks it
  recursively (subfolders included), imports every audio file, and re-scans on
  launch. Individual files can still be hand-picked.
- **Multi-select with a full action sheet.** Long-press a row, select all, then
  favourite / add to playlist / download / queue / delete. The ⋯ sheet is also on
  every row.
- **Import local music** from the Files app / iCloud / Chrome downloads
  (`expo-document-picker` + `expo-file-system`), persisted in the sandbox.
- **Real downloads** with progress, failure reporting, removal and byte sizes.
- **Queue management**: remove a track, clear the queue, “Play Next” /
  “Add to Queue” from the overflow menu, queue view shows the current row.
- **Settings sheet** (haptics, background playback, auto-sync, auto-switch,
  crossfade, storage summary, about).
- **Playback-speed sheet** and speed state persisted.
- **Search improvements**: scope chips (All/Title/Artist/Album), result ranking,
  clear button, helpful empty states.
- **Online screen**: “Downloaded only” filter, pull-to-refresh, empty states.
- **Equalizer**: reset-curve button, per-band reset, custom preset badge.
- **Playlist detail**: total duration, searchable “Add songs”, queue action.
- **CI**: `.github/workflows/ios-build.yml` (typecheck, JS bundle, simulator
  build artefact, unsigned `.ipa` artefact), plus `npm run check` locally.
- **Boot + interaction tests** that run the real bundle in jsdom
  (`scripts/smoke-test.mjs`, `scripts/e2e-web.mjs`, `scripts/e2e-imported.mjs`,
  `scripts/seek-sort-library.mjs`, `scripts/ui-pass2.mjs`).
- **Unit tests for the parts a DOM cannot exercise**: tag parsing and the
  import-naming resolver (`scripts/test-tags.mjs`, 57 checks), the audio-session
  state machine (`scripts/test-audio-session.mjs`, 30), seek clamping, duration
  resolution, colour parsing, and the engine's play-retry watchdog
  (`scripts/test-engine-retry.mjs`, 20 — the real `AudioEngine` against a stubbed
  `expo-audio`).
- **What the tests still cannot tell you.** jsdom has no audio device, no layout
  engine and no gesture recogniser. The suites prove the bundle boots, that the
  right calls reach the right objects, and that the arithmetic is right; they
  cannot prove that sound comes out of a speaker, that a blur renders, or that a
  swipe *feels* right. Those remain device checks. The equalizer is visual only —
  it has no DSP behind it.
- **`.gitignore`** (the repo had none — `node_modules/` would have been
  committed) and a working `eas.json` with development/preview/production.

## Project layout

```
App.tsx                 providers, splash, navigation
components/             chrome (menus/sheets/toast/screen-off), ui kit, tab bar
lib/
  player.tsx            player store (queue, favourites, playlists, sleep, …)
  audioEngine.ts        expo-audio wrapper + wall-clock position + play watchdog
  audioSession.ts       audio-session lifecycle (mode → activate, retried)
  tags.ts               embedded metadata reader (ID3v2/v1, Vorbis, MP4)
  metadata.ts           one naming decision for both import paths
  filename.ts           "Artist - Title" parsing with folder context
  audio.ts             song → bundled loop mapping
  catalog.ts            demo catalog, folders, lyrics
  downloads.ts          persistent download / import files
  eq.ts, format.ts, haptics.ts, selection.tsx, theme.tsx, types.ts
screens/                Tracks, Playlists, Online, Now Playing, Search, …
scripts/
  generate-audio.mjs    regenerates assets/audio/loop-*.wav
  smoke-test.mjs        boot test (jsdom)
  e2e-web.mjs           interaction test (jsdom)
  e2e-imported.mjs      imported playback, album order, corrupt-state recovery
  ui-pass2.mjs          second-pass UI + toast behaviour
  test-tags.mjs         tag reader + naming resolver (unit)
  test-audio-session.mjs audio-session state machine (unit)
  test-engine-retry.mjs engine play-retry watchdog (unit, stubbed expo-audio)
```

## Licence

MIT — see `LICENSE`. Demo audio is generated by this repository and is free to
use; Unsplash artwork URLs remain subject to the Unsplash licence.
