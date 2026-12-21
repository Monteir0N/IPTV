# Handoff: private IPTV player (v2.22.0)

Read this first when you come back to the project. It is written so the EPG tooling project can be developed separately and merged later.

## 1. What it is
A private IPTV web player for the **mHub browser** (mhub.mx; the host app is "vypn" from vypn.net, Electron desktop + Android;
UA like `vypn/1.12.0 ... Electron/21.4.4`). Its native player is believed to be **mpv-based** (the user attached mpv.js files; the
host wraps mpv behind `mhub.video`). Unverified; vypn has no public API docs. Only the mHub text API is documented (https://www.mhub.mx/mhub-api.md).
It loads the user's own M3U/M3U8 playlists **at run time** (changed stream links are picked up on Reload), shows an XMLTV guide, plays through
the native player or hls.js. Delivered as ONE static file, `iptv.html`, built from `src/` by `node build.js`.

- Repository: https://github.com/Monteir0N/IPTV (public; branch `main`). Never commit playlists, backups or credentials.
- Tested by the owner on vypn desktop and phone (v2.21): "fine as it is". The earlier sound loss was solved by the sound on/off button.

## 2. Standing agreements with the owner
- Deliver the full built file named `iptv.html`; do not paste code in chat. Keep chat notes short.
- **Bump `VERSION` on every revision** (`src/js/app/10-core.js`, with a one-line changelog in the trailing comment). The owner checks the top bar to see which deploy is live.
- The repository root `iptv.html` and `dist/iptv.html` are build outputs: commit them with `src/`. `npm run check` fails if they differ.
- Log shows hostnames only, never full URLs (they can hold credentials). The backup export warns that it contains playlist URLs.
- Do not use `??` or `?.` (older WebViews); `tests/check.js` enforces it. No security constraints were otherwise stated.
- The **EPG tooling is a separate project to be merged later** (see section 8). Do not build it in this repo before then.
- Language: the owner writes Portuguese (Portugal) or English; UI text is English.

## 3. Project layout and workflow
    src/index.html            markup + build markers      src/style.css   all CSS
    src/js/boot.js, mhub-stub.js, epg-parser.js            src/js/app/NN-*.js  the app (ONE closure, joined by name order)
    build.js                  src/ -> dist/iptv.html + iptv.html
    tests/                    run.js, check.js, screenshots.js, lib/host.js (fake mHub host), cases/NN-*.test.js
    docs/                     README screenshots             .github/workflows/test.yml   CI

    npm install && npx playwright install chromium
    npm run build   |   npm run check   |   npm test (build + check + browser tests: 79 pass)
    NODE_PATH=$(npm root -g) node tests/screenshots.js     # refresh docs/*.png

Build markers in `src/index.html`: `<!--@script a.js dir/*.js-->` and `<!--@style x.css-->` (globs sorted alphabetically).
`src/js/app/*.js` must stay in name order: the first file opens `(async () => {`, the last closes it. Because the parts share one closure, a function in
one file can call any function from another (declarations are hoisted) but `let/const` state is only usable after its file has run: initialise state in
the file that declares it, call it from handlers.

## 4. Code map (src/js/app)
| file | content |
|---|---|
| 10-core | `VERSION`, `$`, `hosted`, `kv` (mhub.storage or localStorage), IndexedDB helpers `idbGet/idbSet` |
| 20-playlists-favorites | playlists `lists`/`activeId`/`cfg`, `favKey`, `isFav`, `toggleFav`, `routeMem`, `engMem` |
| 30-sources-routes | `ROUTES` (native/proxy/hybrid), `deadMap`, `mergeChannels`, `nextSource`, `cycleSource`, `markWrong`, settings flags `mergeDup`, `hideDead`, `autoEng` |
| 40-state-helpers-search | state vars (`channels`, `view`, `sel`, `epg`, `epgNames`, `epgIds`, `soundOn`...), `headersFor`, `vsend`, `makeMatcher` (fuzzy / regex search) |
| 50-shell-log-views | top bar, `logText()`, `screen(view)`, rail state, back handling |
| 60-epg | `norm` use, `applyEpg`, `loadEpg`, worker runner, download routes, `nowOf`, group counts, EPG panel |
| 70-playlist-manager-backup | M3U parser, manage-playlists panel, edit form, settings (`showSettings`, `updateToggles`), backup export/import (`BK_KEY` whitelist) |
| 80-load-groups-list | `load()`, groups and channels rendering, per-group numbering (`c.dn`) |
| 90-engine-preview | `createEngine` (hls.js), preview (`pOpen`, `placeNative`, `previewError`, `previewPlaying`), `engineFor`, `routeOrder` |
| 95-fullscreen-bar | fullscreen (`start`, `adoptPreview`, `releaseAdopted`, `closePlayer`, `reopenFull`, `gotoIndex`, `zap`), nav bar `#fbar`, pause/sound/exit, number dial |
| 99-controls-start | rail buttons, keyboard handler, `mhubupdate` events, startup |

Views (`screen(w)`): `browse`, `setup` (Manage playlists), `settings`, `edit` (one playlist), `log`. Rail: Manage playlists, All, Favorites, Reload, [gap], Settings, Player, Log.

## 5. Features and where they live
- **Playlists**: several, each `{id,name,url,epg,referer,ua}`; Manage playlists adds/edits/removes (also "Add FREE IPTV List from IPTV.ORG"). Handles 15,000+ channels.
- **Browse**: groups list (alphabetical, star to pin, "Total : N/M" with M = channels with a matched guide in green), channel list with per-group numbers, heart favorites, search (Enter or the filter button; fuzzy ignoring punctuation/accents; `/regex/`; searches programmes; LIVE/Soon toggle), Sort A-Z/Playlist, preview + now/next panel.
- **Favorites** keyed by `favKey(c)` = `id:<tvg-id lower>` else `nm:<norm(group)>|<norm(name)>`.
- **Duplicates**: same favKey + same cleaned name merge into one row (`c.srcs`, `c.si`); preview shows `Source n/m` with prev/next/"Wrong channel"; automatic failover `nextSource`; failing marks `deadMap` (2 failures, url-keyed); choice remembered (`srcPref`, kv `sp:`).
- **Players**: Player button toggles native (`mhub.video`) / hls.js per playlist (kv `pmode:`). hls routes: `proxy` (host stream proxy), `hybrid` (playlist via `mhub.fetch`, segments via proxy), remembered per channel (`rt:`) and playlist (`route:`); VLC user-agent `VLC/3.0.20 LibVLC/3.0.20` unless the playlist sets one. Native: one attempt only (providers refuse rapid reconnects). `ZAP_WAIT` = 500 ms between closing and opening a stream. The host ignores zoom < 1, so a native preview cannot be shrunk into the preview box (known limitation).
- **Optional automatic player switch** (Settings > Player; kv `autoeng`, default off): after a codec/format error (anything not HTTP/network) the other player is tried once; success is remembered per channel (kv `eng:<playlist>`). Not verified against a real failing provider.
- **Shared preview/fullscreen stream**: double click on the preview opens fullscreen by enlarging the same connection (`adoptPreview`), double click on the picture closes. hls: `html.pfull` + browser fullscreen; native: `fullscreen{on}` op.
- **Fullscreen bar** (`#fbar`, auto-hides after 4.5 s): channel tile, name, `Stream #n/m` with source arrows and a "wrong channel" flag, icon buttons (pause, sound, favorite, channel up/down, list, exit), guide row with minutes left and a red progress bar, next programme. Keys: Up/Down channel, Left/Right source, Enter channel list, Space/P pause, M sound, **digits = go to channel number** (overlay `#fDial`, opens after 1.5 s or Enter, Esc cancels, Backspace deletes; numbers are the per-group `c.dn` of the current list).
- **Sound**: one global `soundOn` (kv `sound`), applied on every stream start (hls: muted/volume before play; native: `muted`/`volume` in `video.open` and `muted` re-sent on `playing`). If the browser blocks autoplay with sound the stream starts muted (`autoMuted`) and the first click/key restores it.
- **Backup** (Settings): export/import of whitelisted keys (`BK_KEY`); two presses to confirm import, then reload.
- **Log** (rail): current state only, for diagnosing on a device. Startup errors show in a red box (`src/js/boot.js`).

## 6. mHub API facts relied on
`window.mhub`: `ready`, `fetch` (no CORS; text/html responses are treated as text, corrupting binary segments, hence no bridge-only route), `storage`, `openStream/closeStream` (host proxy), `setBackHandler`, `setImmersive`, `video.open/send/close` plus `mhubupdate` events (`detail.kind==='video'`, `sid`), `openPlayer`, `capabilities`.
Video ops: `play | pause | seek {t} | volume {v} | muted {m} | rate {r} | audio {idx} | quality {idx} | fullscreen {on} | zoom {s,x,y}`. Events: `waiting canplay frame playing pause time meta ended error fullscreen{on} subtitles`. Unused so far: `audio`, `quality`, `seek`, `rate`, `subtitles`.
The native picture is a surface BEHIND the page (so the page is made transparent with `html.native` / `html.nprev`).

## 7. Storage
kv (mhub.storage, else localStorage): `lists`, `active`, `favs`, `sort`, `merge`, `hidedead`, `autoeng`, `sound`, and per playlist id: `sg:<id>` starred groups, `pmode:<id>`, `route:<id>`, `rt:<id>` (channel -> route), `sp:<id>` (source preference), `dead:<id>`, `eng:<id>`. Old `cfg` is migrated to `lists`.
IndexedDB `private-iptv`, store `kv`: `epg:<playlistId>` = `{url,sig,at,data}` (parsed guide, reused for 6 h).
All keys except the guide cache are in the backup whitelist (`BK_KEY` in 70-playlist-manager-backup.js); add new per-playlist keys there AND in `bkCollect`.

## 8. EPG: how it works now, and how to merge the future EPG-tooling project
Current pipeline (60-epg.js, epg-parser.js):
1. `loadEpg(force)` picks the guide addresses (`cfg.epg`, else the playlist header's `url-tvg`/`x-tvg-url`; **several addresses allowed**, separated by commas/spaces/new lines, `epgUrlList()`), downloads them one after the other with `epgFetchOne()` and merges them with `mergeEpg()` (first address wins for the same channel id / cleaned name; a failed address does not stop the others, it is listed in the Log and the saved guide is marked `partial` so it is retried). Each address tries three download routes (Web Worker direct, host stream proxy, mHub bridge), gunzips with `DecompressionStream`, and parses in a **Web Worker** (`parseXmltv` + `epgWorkerMain`, serialised with `toString()`, so they must not reference outside names). Only programmes of channels that match the playlist are kept (`want = {ids, names}`).
2. `parseXmltv` returns `{ids, names, prog}`; `applyEpg(r)` builds `epg` (Map xmltv id -> `[{start,end,title,desc}]` sorted), `epgNames` (normalised name -> id), `epgIds` (lowercase id -> id) and sets `c.epgId` on each channel.
3. **Matching order** in `applyEpg`: `tvg-id` (case-insensitive) -> cleaned channel name -> cleaned `tvg-name`. `norm()` (strip `(..)`/`[..]` tags but keep `(2)`, leading country tag like `PT:`, quality words hd/fhd/uhd/sd/4k/hevc/720p, non-alphanumerics, lower case) exists in TWO identical copies (inside `parseXmltv` and in the main closure); a test enforces they stay identical. Change both.
4. UI consumers: `nowOf(c)`, group counts (`updateGroupCounts`), EPG panel (`renderEpgPanel`), search of programmes, fullscreen bar (`renderBarEpg`).

Planned EPG tooling (separate project): list of channels without a guide match, manual overrides (channel -> xmltv id), time-grid guide. Suggested integration points:
- **Overrides**: store as kv `epgmap:<playlistId>` = `{<favKey>: <xmltv id>}`; add it to `BK_KEY`/`bkCollect`; apply it in `applyEpg` as the first rule (before tvg-id) with `c.epgId = overrideId` if `epg.has(id)`. Note `want` (what the parser keeps; also part of the cache signature `sig`) must also include override ids, otherwise those programmes are dropped at parse time and the saved guide is not refreshed: extend `want.ids` in `loadEpg`.
- **Unmatched list**: iterate `channels.filter(c => !c.epgId)`; the guide's channel list is `epgIds`/`epgNames` (only channels the parser kept) so for suggestions parse the full channel list (modify the parser to also return all `<channel>` ids and display names, cheap).
- **UI**: add a `screen('epg')` view (add `vEpg` section in index.html, rail button above Settings, hide/show in `screen()`, `syncRail`, `back()`), keep tests in `tests/cases/`.
- Keep the Log free of full URLs. Add the new keys to this document.

## 9. Tests
`npm test`: `tests/check.js` (dist/root equal a fresh build, scripts parse, no `??`/`?.`, ids in JS exist in HTML) then `tests/run.js` (79 cases, Chromium via Playwright against `tests/lib/host.js`, a fake mHub host that records `video.open/send/close`, `openStream`, `fetch`, `setImmersive`; optional fake `Hls`). Cases: basics, search, favorites, duplicates/failing, backup, players/routes, shared fullscreen, EPG matching, navigation (source switching + bar), controls/sound, settings/auto switch, channel number. Failing cases show what differed; a case fails on page errors unless `h.allowErrors`.
The fake host only proves the app reacts correctly to host behaviour the fake simulates: when a new host call is used, confirm it on a real device and then teach the fake about it. CI: `.github/workflows/test.yml`.

## 10. Open items / ideas
- Log: show why each of the three EPG download routes failed (status, content type, first bytes).
- Audio-track button (`audio {idx}`) and logging the full `meta` event payload, to learn what the host exposes (audio tracks, quality, subtitles).
- Ideas not built: resume last channel on start, quality/subtitle choice, programme reminders.
- Refactor into real modules (shared state object or ES modules + bundler) was deliberately not done; see README "Code structure".
- No licence chosen (owner's decision).
- Release checklist: bump `VERSION`, `npm test`, commit built files, push to `main`, open the page and check the version in the top bar.

## Update 2.22.1
- Fullscreen failover: when a source fails in fullscreen (hls.js error, native `error` event, or the shared preview stream failing) `fullNext()` in 95-fullscreen-bar.js moves on to the next untried source by itself (`nextSource`, then `reopenFull`), like the preview already did. The Left/Right arrows still choose a source by hand (quality comparison). When all sources failed, `c._exh` stops further automatic tries until the viewer acts (arrows, channel change, reopening fullscreen) or a source plays (`fullPlaying`). Single-source channels are marked failing once. 66 tests (`13-fullscreen-failover`).

## Update 2.23.0
- Several guide addresses per playlist are all loaded and merged (see section 8): before, only the first address of the header's `url-tvg` was used. The saved guide in IndexedDB stores `url` = the addresses joined by a new line. 4 tests (`14-several-guides`). The fake host takes `epgs: [xml, ...]` (null = that address 404s) and `headerEpg: true`.

## Update 2.24.0
- hls.js engine (`createEngine` in 90-engine-preview.js) learned four things from another host-app's code (details in `mhub-browser.md` 8b): (1) `rescue()` repairs a fatal media error twice (second time with `swapAudioCodec`) and a network error once (`startLoad`) before reporting it; HTTP 4xx and `manifestLoad*`/`levelLoad*` are not retried; the Log shows `Note:` (`info.note`). (2) Direct `.ts` URLs get a synthetic one-segment playlist as a blob (`isTs`, `progressive`), not in the bridge route. (3) Sound without picture (audio buffered but no video buffer, or `videoWidth` 0 four seconds after `playing`) calls the new 4th argument `onNoPicture`: with the automatic player switch ON the channel moves to the native player (`switchEngine` in the preview, `start(c, true)` in fullscreen); with it off only the Log note is written (it may be radio). (4) Config: `enableWorker`, `startFragPrefetch`, live manifest timeouts (30 s / 35 s, one retry of 300 ms), start at the segment nearest the live edge. 4 tests (`15-hls-recovery-ts-nopicture`); the fake `Hls` records `startLoad`, `recoverMediaError`, `swapAudioCodec` in `window.__rec`. Not verified on a real provider/device yet (HEVC channel, `.ts` provider).

## Update 2.25.0
- Local playlists. A list entry may carry `local: 'file' | 'copy'` and `fname` (and `url: ''`). `file` = a `FileSystemFileHandle` from `showOpenFilePicker` (Chromium/Electron desktop) kept in IndexedDB key `fh:<id>`; every load re-reads the file, so Reload picks up edits. After a restart the browser may ask for permission: `localText()` (80-load-groups-list.js) then shows an "Allow access to the file" button (needs a click). `copy` = the text kept in IndexedDB key `pl:<id>` (not the 512 KB-limited mHub storage), used when the picker does not exist (Android WebView), for the ordinary file box (`#eFilePick`) and for pasted text (`#eText`). Choosing the file again is how a copy is updated. Edit form: `eLoc` state, `saveLocalData`; deleting a list removes both keys; backup exports the list entries but NOT the file contents or links (the export message says so). `idbSet` now returns true/false. 5 tests (`16-local-playlists`); the file-link test fakes the handle at the IndexedDB level because OPFS does not exist on file://. Not verified in the real vypn (does the Electron picker open? does the Android WebView file box open?): ask the owner; a failing picker falls back to the file box.

## Update 2.25.1
- Owner report (vypn/mHub browser, 2.25.0): the linked local file asked for access but never read it. Cause unknown (the host probably does not grant the File System Access permission). Fix: choosing a file through the picker also stores its text as a copy (`pl:<id>`); `localText()` falls back to that copy when permission is refused, the link is gone or the file cannot be read, and writes the reason into `info.note` (Log line `Note:`, e.g. `did not allow access (prompt, SecurityError)`). Reload asks for permission again each time (a click is a user gesture). Without a copy the "Allow access to the file" button remains. Lists saved with 2.25.0 have no copy until the file is chosen again. Owner's Log line will say whether the host refuses the permission or the picker's handle is unusable.

## Update 2.25.2
- Confirmed on the owner's vypn: the host answers `denied` to the File System Access permission, so a linked file never works there (Log: `did not allow access to the file (denied)`). On the first `denied`, kv `nolink='1'` is stored (not part of the backup: it is host specific); from then on "Choose a file" skips `showOpenFilePicker` and uses the ordinary file box (stored copy; updating = choose the file again) and the form says "This host does not allow linked files". Desktop Chrome/Electron builds that do grant access keep the link.
