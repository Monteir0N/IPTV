'use strict';
// Fake mHub host for iptv.html.
// Loads the real iptv.html in headless Chromium, but answers https://mhub.mx/mhub.js with a stub `window.mhub`
// that keeps storage in memory, serves the playlist/EPG from memory, and RECORDS every call (video, streams...)
// so a test can look at what the app asked the host to do. Everything else on the network is blocked.
// It can also replace hls.js with a fake `Hls` class that records loadSource() and lets a test fire hls errors.
const fs = require('fs');
const path = require('path');

const FILE = path.resolve(process.env.IPTV_FILE || path.join(__dirname, '..', '..', 'dist', 'iptv.html'));

// Build M3U text from [{name, id, group, url, tvgName}]
function m3u(list) {
  return '#EXTM3U\n' + list.map(c =>
    '#EXTINF:-1 ' + (c.id ? 'tvg-id="' + c.id + '" ' : '') + (c.tvgName ? 'tvg-name="' + c.tvgName + '" ' : '') +
    'group-title="' + (c.group || '') + '",' + c.name + '\n' + c.url).join('\n') + '\n';
}

function stubSource(o) {
  return `
window.__calls = []; window.__sid = null; window.__hls = [];
const store = ${JSON.stringify(o.store)};
window.__store = store;
const fetchMap = ${JSON.stringify(o.fetchMap)};
const rec = (fn, args) => window.__calls.push({ fn, args });
window.mhub = {
  ready: Promise.resolve(true),
  capabilities: ${JSON.stringify(o.caps)},
  device: { insets: {} },
  storage: { get: async k => store[k], set: async (k, v) => { store[k] = v; } },
  fetch: async (url, opts) => {
    rec('fetch', [url]);
    const m = fetchMap[url];
    if (!m) return { ok: false, status: 404, url, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), headers: { get: () => '' } };
    const bytes = new TextEncoder().encode(m.text);
    return { ok: true, status: 200, url, text: async () => m.text, arrayBuffer: async () => bytes.buffer, headers: { get: () => m.type || '' } };
  },
  openStream: async o => { rec('openStream', [o.url]); return { url: o.url, base: 'http://127.0.0.1:1/p', proxied: true }; },
  closeStream: u => rec('closeStream', [u]),
  setBackHandler() {}, setSearch() {}, setImmersive: v => rec('setImmersive', [v]),
  video: {
    open: o => { window.__sid = o.sid; rec('video.open', [o.url, o.sid, o.headers, { muted: o.muted, volume: o.volume }]); },
    send: (sid, op, args) => rec('video.send', [op, args]),
    close: sid => rec('video.close', [sid])
  },
  openPlayer: () => false
};
`;
}

const FAKE_HLS = `
class Hls {
  constructor(conf) { this.conf = conf; this.h = {}; this.src = null; window.__hls.push(this); }
  static isSupported() { return true; }
  on(ev, fn) { (this.h[ev] = this.h[ev] || []).push(fn); }
  loadSource(u) { this.src = u; }
  attachMedia(el) { this.el = el; }
  startLoad(p) { (window.__rec = window.__rec || []).push('startLoad'); } stopLoad() {}
  recoverMediaError() { (window.__rec = window.__rec || []).push('recover'); } swapAudioCodec() { (window.__rec = window.__rec || []).push('swap'); }
  destroy() { this.dead = true; }
  emit(ev, d) { (this.h[ev] || []).forEach(f => f(ev, d)); }
}
Hls.Events = { MANIFEST_PARSED: 'manifestParsed', ERROR: 'hlsError' };
Hls.DefaultConfig = { loader: class { load() {} abort() {} destroy() {} } };
window.Hls = Hls;
`;

// Opens the app. Options:
//   playlist  array for m3u() or ready-made M3U text     epg   XMLTV text served for the playlist's EPG url
//   store     initial storage (merged over the defaults) caps  host capabilities (default: video + proxy)
//   epgs      array of XMLTV texts, served at http://epg.example/g1.xml, g2.xml ... (null = that address 404s); listed in the
//             playlist's EPG field, or in the playlist header's url-tvg when headerEpg is true
//   hls       true = install the fake Hls                 width/height  viewport
async function open(browser, o = {}) {
  let text = typeof o.playlist === 'string' ? o.playlist : m3u(o.playlist || []);
  const epgUrls = (o.epgs || []).map((x, i) => 'http://epg.example/g' + (i + 1) + '.xml');
  if (o.epgs && o.headerEpg) text = text.replace('#EXTM3U', '#EXTM3U url-tvg="' + epgUrls.join(',') + '"');
  const store = Object.assign({
    lists: JSON.stringify([{ id: 'p1', name: 'Test', url: 'http://pl.example/a.m3u', epg: o.epg ? 'http://epg.example/g.xml' : (o.epgs && !o.headerEpg ? epgUrls.join(',') : ''), referer: '', ua: '' }]),
    active: 'p1'
  }, o.store || {});
  const fetchMap = { 'http://pl.example/a.m3u': { text } };
  if (o.epg) fetchMap['http://epg.example/g.xml'] = { text: o.epg };
  (o.epgs || []).forEach((x, i) => { if (x) fetchMap[epgUrls[i]] = { text: x }; });
  const caps = o.caps || ['video', 'streamProxy', 'clientFetch'];
  const ctx = await browser.newContext({ viewport: { width: o.width || 1300, height: o.height || 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith('file:') || u.startsWith('blob:') || u.startsWith('data:')) return r.continue();
    if (u.includes('mhub.mx/mhub.js')) return r.fulfill({ contentType: 'text/javascript', body: stubSource({ store, fetchMap, caps }) });
    if (/hls(\.min)?\.js/.test(u)) return r.fulfill({ contentType: 'text/javascript', body: o.hls ? FAKE_HLS : '' });
    return r.abort(); // EPG/streams never touch the network: the stub answers instead
  });
  await page.goto('file://' + FILE);
  await page.waitForFunction(() => document.querySelectorAll('#groups .grp, #list .row').length > 0, null, { timeout: 8000 }).catch(() => {});

  const h = {
    page, errors,
    sleep: ms => page.waitForTimeout(ms),
    calls: fn => page.evaluate(f => window.__calls.filter(c => !f || c.fn === f), fn || null),
    store: () => page.evaluate(() => Object.assign({}, window.__store)),
    rows: () => page.$$eval('#list .row', rs => rs.map(r => ({ text: r.textContent.replace(/\s+/g, ' ').trim(), dead: r.classList.contains('dead') }))),
    names: () => page.$$eval('#list .row .nm', ns => ns.map(n => n.textContent)),
    groups: () => page.$$eval('#groups .grp', gs => gs.map(g => g.textContent.replace(/\s+/g, ' ').trim())),
    all: async () => { await page.click('#rAll'); await page.waitForTimeout(250); },
    clickRow: async name => { await page.click('#list .row:has(.nm:text-is("' + name + '")) .ch'); },
    screen: async id => { await page.click(id); await page.waitForTimeout(250); },
    log: async () => { await page.click('#rLog'); await page.waitForTimeout(250); return page.textContent('#logText'); },
    emitVideo: (ev, extra) => page.evaluate(([ev, extra]) =>
      window.dispatchEvent(new CustomEvent('mhubupdate', { detail: Object.assign({ kind: 'video', sid: window.__sid, ev }, extra || {}) })), [ev, extra]),
    emitHls: (i, ev, data) => page.evaluate(([i, ev, data]) => window.__hls[i].emit(ev, data), [i, ev, data]),
    previewPlaying: () => page.evaluate(() => document.querySelector('#pv').dispatchEvent(new Event('playing'))),
    waitFor: (fn, arg, ms) => page.waitForFunction(fn, arg, { timeout: ms || 6000 }),
    close: () => ctx.close()
  };
  return h;
}

module.exports = { open, m3u, FILE };
