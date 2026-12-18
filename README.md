# My Web IPTV Player

A private IPTV player for the **mHub browser** (mhub.mx, the "vypn" app on Android and desktop). It loads your own M3U/M3U8
playlists at run time, shows an XMLTV guide (now / next), and plays through the host's native player or hls.js.
The finished product is ONE static file, `iptv.html`; the source lives in `src/` and `build.js` joins it.

![Browse view](docs/browse.png)
![Fullscreen bar](docs/fullscreen-bar.png)

## Use
Upload `iptv.html` (repository root, identical to `dist/iptv.html`) to any static host and open it in the mHub browser.
The version is shown in the top bar: check it after each deploy.

## Develop
    npm install
    npx playwright install chromium     # once, for the browser tests
    npm run build                       # src/ -> dist/iptv.html and iptv.html
    npm run check                       # static checks (no browser)
    npm test                            # build + check + 70 browser tests against a fake mHub host

Always bump `VERSION` in `src/js/app/10-core.js` for a change you will deploy. Commit the built `iptv.html` and `dist/iptv.html`
together with `src/` (`check` fails if they are out of date). GitHub Actions (`.github/workflows/test.yml`) runs check + tests on every push.

## Layout
- `src/index.html` markup; `<!--@script ...-->` and `<!--@style ...-->` markers are expanded by `build.js`
- `src/style.css` all styles
- `src/js/boot.js`, `mhub-stub.js` startup diagnostics, stub of the mHub API for plain browsers
- `src/js/epg-parser.js` XMLTV parser and worker entry (copied into a Web Worker with `Function.toString()`, so self-contained)
- `src/js/app/NN-*.js` the application, joined in name order into ONE script (see "Code structure")
- `tests/` fake host (`lib/host.js`), cases (`cases/`), static checks (`check.js`), screenshot maker (`screenshots.js`)
- `HANDOFF.md` everything needed to continue the project (read this first)

## Code structure
The app is one async function (closure) whose state (channels, selection, players, sound, ...) is shared by all parts, so
`src/js/app/*.js` are source-level parts of ONE script, not separate modules. Each file starts with a one-line header naming
its topic, and `HANDOFF.md` has a code map. Turning them into real modules would need a shared state object or ES modules
and a bundler step; it is possible but was judged not worth the risk while the app works.

## Not included
No licence file has been chosen. No playlists or credentials are stored in the repository (they live on the user's device).
