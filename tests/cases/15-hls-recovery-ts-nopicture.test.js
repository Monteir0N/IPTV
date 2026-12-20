'use strict';
// 2.24.0: hls.js repairs fatal errors on the spot, direct .ts streams get a synthetic playlist, sound without picture switches player.
const CH = [{ name: 'Alpha', id: 'Alpha.pt', group: 'G', url: 'http://a1.example/alpha' }, { name: 'Tee', id: 'Tee.pt', group: 'G', url: 'http://t1.example/live/9.ts' }];
const hlsStore = { 'pmode:p1': 'hls' };
const count = h => h.page.evaluate(() => (window.__hls || []).length);
const rec = h => h.page.evaluate(() => window.__rec || []);
module.exports = [
  ['fatal media error: repaired twice (second time swaps the audio codec), the third one is a real failure', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH, hls: true, store: hlsStore }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500);
    eq(await count(h), 1);
    await h.emitHls(0, 'hlsError', { fatal: true, type: 'mediaError', details: 'bufferAppendError' });
    eq(await rec(h), ['recover']); eq(await count(h), 1, 'no restart');
    await h.emitHls(0, 'hlsError', { fatal: true, type: 'mediaError', details: 'bufferAppendError' });
    eq(await rec(h), ['recover', 'swap', 'recover']);
    await h.emitHls(0, 'hlsError', { fatal: true, type: 'mediaError', details: 'bufferAppendError' }); await h.sleep(1600);
    ok((await count(h)) >= 2, 'third failure moves on to the next route');
  }],
  ['fatal network error (not a refusal): reloaded once; an HTTP 403 is not retried', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH, hls: true, store: hlsStore }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500);
    await h.emitHls(0, 'hlsError', { fatal: true, type: 'networkError', details: 'fragLoadError' });
    eq(await rec(h), ['startLoad']);
    await h.emitHls(0, 'hlsError', { fatal: true, type: 'networkError', details: 'fragLoadError', response: { code: 403 } }); await h.sleep(1600);
    eq(await rec(h), ['startLoad'], 'no second reload for a 403');
    ok((await count(h)) >= 2);
  }],
  ['direct .ts stream: hls.js gets a one-segment playlist (blob) and loads it progressively', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH, hls: true, store: hlsStore }); await h.all();
    await h.clickRow('Tee'); await h.sleep(1500);
    const r = await h.page.evaluate(() => ({ src: window.__hls[0].src, prog: window.__hls[0].conf.progressive }));
    ok(/^blob:/.test(r.src), 'source is a blob playlist, was ' + r.src); eq(r.prog, true);
    const h2 = await open({ playlist: CH, hls: true, store: hlsStore }); await h2.all();
    await h2.clickRow('Alpha'); await h2.sleep(1500);
    ok(!/^blob:/.test(await h2.page.evaluate(() => window.__hls[0].src)), 'normal streams are untouched');
  }],
  ['sound without picture: with the automatic switch on the native player takes over; off = nothing changes', async ({ open, eq, ok }) => {
    const fake = h => h.page.evaluate(() => { const v = document.querySelector('#pv'); for (const [k, x] of [['readyState', 4], ['paused', false], ['videoWidth', 0]]) Object.defineProperty(v, k, { configurable: true, get: () => x }); v.dispatchEvent(new Event('playing')); });
    const on = await open({ playlist: CH, hls: true, store: Object.assign({ autoeng: '1' }, hlsStore) }); await on.all();
    await on.clickRow('Alpha'); await on.sleep(1500);
    eq((await on.calls('video.open')).length, 0, 'hls.js first');
    await fake(on); await on.sleep(5600);
    ok((await on.calls('video.open')).length >= 1, 'native player opened');
    const off = await open({ playlist: CH, hls: true, store: hlsStore }); await off.all();
    await off.clickRow('Alpha'); await off.sleep(1500);
    await fake(off); await off.sleep(5600);
    eq((await off.calls('video.open')).length, 0, 'switch off: stays on hls.js');
  }]
];
