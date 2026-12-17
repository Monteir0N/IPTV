'use strict';
const CH = [
  { name: 'Alpha', id: 'A.pt', group: 'G', url: 'http://a.example/alpha.m3u8' },
  { name: 'Beta', id: 'B.pt', group: 'G', url: 'http://a.example/beta.m3u8' }
];
module.exports = [
  ['native mode opens the native player once with the playlist headers (no forced VLC agent)', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500);
    const o = await h.calls('video.open');
    eq(o.length, 1); eq(o[0].args[0], 'http://a.example/alpha.m3u8');
    eq(Object.keys(o[0].args[2] || {}).includes('User-Agent'), false);
  }],
  ['the Player button switches mode and remembers it per playlist', async ({ open, eq, has }) => {
    const h = await open({ playlist: CH });
    has(await h.page.textContent('#rPlayer'), 'Native');
    await h.page.click('#rPlayer'); await h.sleep(250);
    has(await h.page.textContent('#rPlayer'), 'HLS');
    eq((await h.store())['pmode:p1'], 'hls');
    const again = await open({ playlist: CH, store: await h.store() });
    has(await again.page.textContent('#rPlayer'), 'HLS');
  }],
  ['hls mode: proxy route first with the VLC agent, then hybrid; the winner is remembered per channel', async ({ open, eq, ok, has }) => {
    const h = await open({ playlist: CH, hls: true, store: { 'pmode:p1': 'hls' } }); await h.all();
    await h.clickRow('Alpha');
    await h.waitFor(() => window.__hls.length >= 1);
    eq(await h.page.evaluate(() => window.__hls[0].conf.loader === undefined), true, 'first attempt = plain proxy route');
    await h.emitHls(0, 'hlsError', { fatal: true, details: 'manifestLoadError', response: { code: 403 }, url: 'http://127.0.0.1:1/p' });
    await h.waitFor(() => window.__hls.length >= 2, null, 8000);
    ok(await h.page.evaluate(() => typeof window.__hls[1].conf.loader === 'function'), 'second attempt = hybrid route');
    await h.previewPlaying(); await h.sleep(300);
    const s = await h.store();
    eq(JSON.parse(s['rt:p1'])['id:a.pt'], 'hybrid'); eq(s['route:p1'], 'hybrid');
    has(await h.log(), 'this channel: hybrid');
    // next visit: hybrid is tried first for that channel
    const h2 = await open({ playlist: CH, hls: true, store: s }); await h2.all();
    await h2.clickRow('Alpha'); await h2.waitFor(() => window.__hls.length >= 1);
    ok(await h2.page.evaluate(() => typeof window.__hls[0].conf.loader === 'function'), 'remembered route goes first');
  }],
  ['the hls fullscreen reuses the route that played the preview', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH, hls: true, store: { 'pmode:p1': 'hls' } }); await h.all();
    await h.clickRow('Alpha'); await h.waitFor(() => window.__hls.length >= 1);
    await h.previewPlaying(); await h.sleep(200);
    await h.page.dblclick('#pbox'); await h.sleep(300);
    eq(await h.page.evaluate(() => window.__hls.length), 1, 'no second connection');
    ok(await h.page.evaluate(() => document.documentElement.classList.contains('pfull')), 'preview box is pinned over the window');
    await h.page.dblclick('#player'); await h.sleep(300);
    ok(!(await h.page.evaluate(() => document.documentElement.classList.contains('pfull'))), 'shrunk back');
    eq(await h.page.evaluate(() => window.__hls[0].dead || false), false, 'the stream was not stopped');
  }]
];
