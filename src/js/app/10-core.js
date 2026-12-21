// [src/js/app] 10-core.js: core: version, storage helpers (kv, IndexedDB). Part of ONE closure (joined by build.js), see README.md.
(async () => {
  // Bump this on every change so you can verify a new deploy is live (top bar and Log).
  const VERSION = '2.25.2 \u00b7 2026-12-21'; // 2.25.2: once the host answers 'denied' to file access, chosen files are stored as copies (no more link); 2.25.1: a linked playlist file also keeps a saved copy, used (with a Log note) when the host refuses access to the file; 2.25.0: local playlists (a link to a file on desktop, a stored copy elsewhere or from pasted text); 2.24.0: hls.js repairs fatal media/network errors before failing, direct .ts streams play through hls.js, sound-without-picture triggers the automatic player switch, live-edge start + longer manifest timeout; 2.23.0: several guide addresses per playlist are all loaded and merged; 2.22.1: a failing source in fullscreen now moves on to the next source by itself (like the preview); 2.22.0: channel by number in fullscreen (type digits), build writes the root copy, checks + CI; 2.21.1: Manage playlists/list bar/Settings toggle their panel, Settings sits at the bottom of the rail; 2.21.0: Manage playlists and Settings are separate screens, optional automatic player switch on codec errors (per-channel memory); 2.20.0: redesigned fullscreen bar (icons, big channel tile, guide with progress bar, favorite button); 2.19.0: pause/sound/exit buttons in the fullscreen bar, one sound state for every stream (fixes lost sound after switching), code split into src/; 2.18.0: source switching in preview, fullscreen navigation bar with channel list; 2.17.0: failing-link marks, duplicate sources with failover, settings backup/restore; 2.16.0: favorites by stable key (tvg-id / group+name), route table + per-channel route memory; 2.15.0: search applied by button/Enter with icon, LIVE/Soon button, new placeholder; 2.14.1: always leave fullscreen when the player closes; 2.14.0: double click opens/closes fullscreen, Up/Down zap, no preview/fullscreen buttons, 0.5 s zap pause; 2.13.0: fullscreen reuses the preview's connection; 2.12.0: groups show total/EPG-matched counts; 2.11.0: EPG matching also uses tvg-name and ignores country tags/quality words; 2.10.1: native preview uses the same headers as fullscreen; 2.10.0: manual Player toggle in the rail, remembered per playlist; Manage playlists button on top; 2.9.0: route order native, hybrid, proxy; 1 s before each attempt; remembered per playlist; 2.8.0: automatic engine (hls.js then native) shared by preview and fullscreen; 2.7.9: fullscreen waits 1.3 s after a running preview; 2.7.8: hybrid preview route (playlist via bridge, segments via proxy); 2.7.7: Log lists every preview attempt; 2.7.6: preview tries proxy, proxy+VLC UA, then bridge; 2.7.5: Log shows what the bridge returned for a segment; 2.7.4: preview retry uses mhub.fetch bridge route; 2.7.3: preview defaults to hls.js; 2.7.2: zoom re-send; 2.7.1: comments only

  const $ = s => document.querySelector(s);
  $('#ver').textContent = 'v' + VERSION.split(' ')[0];
  $('#verFull').textContent = 'Version ' + VERSION;
  const hosted = await mhub.ready;
  window.__boot.up(); // the page script is running: hide "Starting..."
  const parse = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } };
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // Keep the page below the host's own bar (phones).
  function applyInsets() {
    const i = hosted && mhub.device && mhub.device.insets;
    document.documentElement.style.setProperty('--it', ((i && i.top) || 0) + 'px');
    document.documentElement.style.setProperty('--ib', ((i && i.bottom) || 0) + 'px');
  }
  applyInsets();

  // Small settings storage: mhub.storage inside the app, localStorage otherwise.
  const kv = {
    async get(k) {
      if (hosted && mhub.storage) { try { return await mhub.storage.get(k); } catch (e) {} }
      try { return localStorage.getItem(k); } catch (e) { return null; }
    },
    async set(k, v) {
      if (hosted && mhub.storage) { try { await mhub.storage.set(k, v); return; } catch (e) {} }
      try { localStorage.setItem(k, v); } catch (e) {}
    }
  };

  // Big data (the parsed guides) goes to IndexedDB; any failure just means no cache.
  function idbOpen() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('private-iptv', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function idbGet(k) {
    try {
      const db = await idbOpen();
      return await new Promise((res, rej) => {
        const q = db.transaction('kv').objectStore('kv').get(k);
        q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
      });
    } catch (e) { return undefined; }
  }
  async function idbSet(k, v) {
    try {
      const db = await idbOpen();
      await new Promise((res, rej) => {
        const t = db.transaction('kv', 'readwrite');
        t.objectStore('kv').put(v, k);
        t.oncomplete = res; t.onerror = () => rej(t.error);
      });
      return true;
    } catch (e) { return false; }
  }
  async function idbDel(k) {
    try {
      const db = await idbOpen();
      await new Promise((res, rej) => {
        const t = db.transaction('kv', 'readwrite');
        t.objectStore('kv').delete(k);
        t.oncomplete = res; t.onerror = () => rej(t.error);
      });
    } catch (e) {}
  }

