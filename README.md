# My Web IPTV Player

A private IPTV player delivered as ONE static file (`dist/iptv.html`) for the mHub browser.
The source lives in `src/` and `build.js` joins it into that single file.

    npm install        # only needed for the tests (playwright)
    npm run build      # src/ -> dist/iptv.html
    npm test           # build + 54 browser tests against a fake mHub host (tests/)

Deploy: upload `dist/iptv.html` (the version shows in the top bar).

## Layout
- `src/index.html` - markup + `<!--@script ...-->` / `<!--@style ...-->` markers that build.js expands
- `src/style.css` - all styles
- `src/js/boot.js`, `mhub-stub.js` - startup diagnostics, mHub stub for plain browsers
- `src/js/epg-parser.js` - XMLTV parser + worker entry (also run in a Web Worker)
- `src/js/app/NN-*.js` - the application, joined in name order into ONE script

Why `app/*.js` are not independent modules: the app is one async closure whose state (channels, selection,
players, sound, ...) is shared by all parts. Splitting is a source-level split; the build joins them again.
True runtime modules would need a shared state object or ES modules (possible refactor, not done).

## Tests
`tests/run.js [--grep text]`, cases in `tests/cases/`, fake host in `tests/lib/host.js`
(`IPTV_FILE=...` tests another file). See `tests/README.md`. EPG tooling is planned as a separate project.
