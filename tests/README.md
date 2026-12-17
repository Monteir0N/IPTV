# iptv-tests

Headless-browser tests for `dist/iptv.html`. They load the real page in Chromium with a **fake mHub host**
(`lib/host.js`): storage lives in memory, the playlist and guide are served from memory, and every call the app
makes to the host (native video, streams, fullscreen...) is recorded so a test can check it. hls.js can be
replaced by a fake that lets a test fire playback errors. Nothing touches the network.

## Run

    npm install
    npx playwright install chromium     # once
    npm test                            # all tests
    node run.js --grep favorites        # only tests whose file or name contains "favorites"
    IPTV_FILE=/path/to/dist/iptv.html npm test

By default the file tested is `../dist/iptv.html` (put this folder next to it).
Output is `PASS` / `FAIL` per test with a summary; the exit code is 1 when anything fails.

## What is covered

search (apply/clear/fuzzy/regex), name matching, favorites (migration, stable keys, changed links), duplicate
sources and failover, failing-link marks, settings backup/restore, native/hls route choice and memory,
shared preview-to-fullscreen handoff (native and hls), arrow-key channel changes, EPG parsing and matching.

## What it cannot tell you

It proves the app reacts correctly to the host behaviour the fake *simulates*. It cannot prove that the real
vypn/mHub host behaves that way (for example it ignored `zoom` values below 1 although the docs did not say so).
Check new host calls on a real device and then add the observed behaviour to `lib/host.js`.

## Adding a test

Create `cases/NN-name.test.js` exporting `[[name, async ({open, ok, eq, has}) => {...}], ...]`.
`open({playlist, store, caps, hls, epg})` returns a handle: `h.page` (Playwright), `h.rows()`, `h.names()`,
`h.groups()`, `h.calls('video.open')`, `h.store()`, `h.emitVideo('playing')`, `h.emitHls(i, 'hlsError', {...})`.
Selectors and storage keys are listed at the top of `dist/iptv.html` (HANDOFF notes).
