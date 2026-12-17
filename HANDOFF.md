# Handoff: Private IPTV player (iptv.html, v2.18.0)

## Objective
A private IPTV web player, delivered as ONE static HTML file (`iptv.html`, ~75 KB, no build step, no backend).
It runs inside the **mHub browser** (mhub.mx, "vypn") on Android phone and Electron desktop, using the `window.mhub` Browser API
(https://www.mhub.mx/mhub-api.md). It loads the user's own M3U/M3U8 playlist(s) **at run time**, so changed stream links are
picked up on reload. (An mHub "addon" of static JSON was rejected: it cannot follow changing links.)

## What has been built
- **Playlists:** several, each with its own EPG URL, optional referer/user-agent. Manager in Settings. "Add FREE IPTV List from IPTV.ORG" button (`https://iptv-org.github.io/iptv/index.country.m3u`). Handles 15,000+ channels.
- **UI:** top bar (clock, title + version, status: playlist / EPG / Ready, current playlist), left rail (Favorites, Settings, Log), groups list, channels list, search bar, preview player, EPG panel (now / next). Thin scrollbars; left column fixed width, the preview/EPG area absorbs resizing.
- **Groups & channels:** per-group numbering starting at 1; A-Z sort (toggle to playlist order); channel favorites (heart); starred groups pinned under Favorites; opens on Favorites if any.
- **Search:** fuzzy (accent-insensitive, any punctuation between letters: "sport tv 1" finds "sport.tv 1" and "sporttv1"); `/regex/` for raw regex; also searches programmes on now / next 3 h.
- **EPG (XMLTV, 70+ MB OK):** regex parser in a Web Worker (page never freezes), gzip via DecompressionStream, three download routes (worker direct, host stream proxy, mHub bridge), per-playlist IndexedDB cache (6 h), matching by tvg-id then normalized name.
- **Playback:** native host player (`mhub.video`) for preview and fullscreen, with fallbacks to hls.js via the host stream proxy and `mhub.openPlayer`. Preview starts after 350 ms, one auto-retry with a VLC user-agent.
- **Diagnostics:** red startup error box, Log view (current state only, hostnames only - never full URLs, they may hold credentials), version shown in top bar (bump `VERSION` on every edit to verify deploys).

## Code map
Everything is in `iptv.html`; the top-of-file comment repeats this. Order: startup diagnostics, mhub.js + stub, hls.js, CSS, HTML, `parseXmltv` + `epgWorkerMain` (serialised into the worker, so no outside references), then the main async IIFE: storage (`kv`, IndexedDB), playlists, state, search (`makeMatcher`), top bar/Log, EPG (`loadEpg`, `applyEpg`), `parseM3U`, playlist manager, `load`, groups/channels (`buildGroups`, `render`), engines, preview (`placeNative`), fullscreen, controls, key handling.

Storage keys: `lists`, `active`, `favs` (stable keys: `id:<tvg-id>` or `nm:<group>|<name>`; old URL entries are converted on load), `rt:<playlistId>` (hls route that worked per channel), `sg:<playlistId>`, `sort`, `peng`; IndexedDB `private-iptv/kv` key `epg:<playlistId>`.

## Tests
`iptv-tests/` (separate zip) runs the real `iptv.html` in headless Chromium against a fake mHub host (`lib/host.js`) that records every host call: `npm install && npx playwright install chromium && npm test`. 47 checks cover search, favorites, duplicates/failover, failing marks, backup, route choice and memory, shared fullscreen, arrow zapping and EPG matching. It only proves the app reacts correctly to the host behaviour the fake simulates; confirm new host calls on a real device and then teach the fake about them.

## Reusing it in another project
- Keep the file self-contained; only external scripts are `https://mhub.mx/mhub.js` and hls.js from jsDelivr. A stub keeps it alive outside mHub (no CORS bypass, no native player).
- To embed elsewhere, change the playlist source (`lists` / `load()`), storage (`kv`) and the `mhub.*` calls; everything else is plain DOM.
- Static hosting only; no server config needed.

## Failing links, duplicates, backup (v2.17.0)
- **Failing links:** `deadMap` (url -> failures, kv `dead:<playlistId>`). A failure counts only when every route failed for that source; success clears it. After `DEAD_AFTER` (2) failures a source is "failing": the channel is dimmed with a warning mark, or hidden with Settings > "Hide failing channels". "Clear failure marks" resets it. Marks are keyed by URL, so they vanish when links change.
- **Duplicates:** `mergeChannels()` merges entries with the same `favKey` AND the same cleaned name into one row (`c.srcs`, `c.si`, shown as "x3"); failing sources go last. When all routes fail for the source in use, `nextSource()` switches to the next one and the preview restarts; the source that works moves to the front. Settings > "Merge duplicate channels" (kv `merge`, default on) toggles it without reloading. `allCh` = every entry, `channels` = merged list.
- **Backup:** Settings > Export settings (clipboard + download + text box) and Import (file or pasted text, two presses to confirm, then reload). Only whitelisted keys (`BK_KEY`) are written. The file holds playlist URLs, which may contain passwords.
- **Not done (planned as a separate project, then merged):** EPG tooling (unmatched-channel list, manual guide overrides, time-grid guide).

## Source switching and the fullscreen bar (v2.18.0)
- **Preview:** a merged channel shows a "Source 2/3 . host" row under the picture with previous/next buttons and "Wrong channel". Switching restarts the preview after `ZAP_WAIT`; the pick is saved per channel (`srcPref`, kv `sp:<playlistId>`) and that source is first on the next load. "Wrong channel" marks the source failing for good (`markWrong`) and moves on.
- **Fullscreen bar** (`#fbar`, auto-hides after 4.5 s, returns on mouse move/tap/key): channel number, name, source, now/next from the guide, buttons for source back/next, wrong, channel back/next and a channel list (window of 300 around the current channel in the current group/search). Keys: Up/Down = channel, Left/Right = source, Enter = list. All changes go through `reopenFull()` (close now, open after `ZAP_WAIT`).

## Favorites and routes (v2.16.0)
Favorites are keyed by `favKey(c)` (tvg-id, else group+cleaned name), so a changed stream link keeps the heart. All ways to play a stream live in the `ROUTES` table (`native`, `proxy`, `hybrid`); `routeOrder(c)` puts the route remembered for the channel first, then the playlist's, then the default. The mhub.fetch-only "bridge" route was dropped on purpose (it corrupts segments served as text/html).

## Shared player (v2.13.0)
Fullscreen no longer opens a second connection when the preview of the same channel is playing: `adoptPreview()` enlarges the preview's own stream (hls.js: `#pbox` pinned over the window via `html.pfull` + browser fullscreen; native: zoom reset + `mhub.video.send(sid,'fullscreen',{on:true})`), and `releaseAdopted()` hands it back on close. Fullscreen is opened and closed with a double click; Up/Down arrows zap (no on-screen buttons). Zapping closes the current stream and opens the next after ZAP_WAIT (500 ms; raise it if a provider refuses quick reconnects). If the preview is not playing, fullscreen opens its own connection as before.

## Open issues
1. *(Resolved)* The custom EPG that reported "EPG failed" was a test link that was not publicly reachable; a public URL works. Still worth doing: have the Log show why each of the three EPG routes failed (status, content type, first bytes).
2. **Native player cannot be scaled into the preview box** (host ignores zoom < 1), so a native preview shows an unscaled picture. The player is now chosen manually with the "Player" button in the left bar (native or hls.js), remembered per playlist (kv pmode:<playlistId>). Native mode makes one attempt only (the provider refuses rapid reconnects); hls mode tries proxy and hybrid routes, remembered one first (kv route:<playlistId>). Fullscreen uses the chosen player.
3. **MediaError 4** on some channels = unsupported codec, dead or blocked stream. Optional automatic player switch implemented in 2.21.0 (Settings > Player, default off): see below.
4. Check the version in the top bar after every deploy (currently v2.15.0) to be sure the new file is live.


## Update 2.19.0
- Code is now split: see `iptv-player/README.md` (src/ -> `node build.js` -> dist/iptv.html). The code map above refers to sections that are now the files `src/js/app/NN-*.js`.
- Fullscreen bar has Pause/Play, Sound/Muted and Exit buttons (keys Space/P, M). One global sound state (`soundOn`, kv `sound`) is applied to every stream start (hls: muted/volume set before play; native: muted/volume in `video.open` and `muted` re-sent on 'playing'). Previously an autoplay-rejection fallback set `el.muted = true` permanently for the fullscreen element and native fullscreen opened without volume/muted. Not reproduced on a real device; the Log now shows `Sound: on/off`.
- Tests: 53 passing (`npm test`).

- Note from the user: the native player inside vypn is believed to be MVP (Modern Video Player). Not verified; useful when looking for what headers/codecs/ops it supports.

## Update 2.20.0
- Fullscreen bar redesigned: big channel tile, name, "Stream #n/m" with source arrows, icon buttons (pause, sound, favorite, channel up/down, list, exit), guide with minutes left, red progress bar and the next programme. Code: `95-fullscreen-bar.js` (icons `IC`, `renderBarEpg`), CSS `#fbar` in `style.css`. 54 tests.

## Update 2.21.0
- Left rail: **Manage playlists** (folder icon; only add/edit/remove playlists, view `setup`) and **Settings** (gear icon, directly above Player; view `settings`, section `#vSettings`: guide refresh, merge/hide failing, automatic player switch, backup, version).
- Automatic player switch (kv `autoeng`, default off): when a preview fails with a codec/format error (not HTTP/network), the other player (native <-> hls.js) is tried once after ZAP_WAIT; the one that works is remembered per channel (kv `eng:<playlistId>`, `engMem`, `engineFor(c)` in 90-engine-preview.js). Fullscreen follows the preview's engine. Log shows its state. Not tested against a real provider.
- 58 tests.
