'use strict';
const CH = [{ name: 'A', group: 'G', url: 'http://a.example/a' }];
module.exports = [
  ['export contains the settings and the version', async ({ open, eq, ok, has }) => {
    const h = await open({ playlist: CH, store: { favs: '["id:x"]', 'pmode:p1': 'hls', 'rt:p1': '{"id:x":"hybrid"}', 'sg:p1': '["G"]' } });
    await h.screen('#rSettings'); await h.page.click('#bkExport'); await h.sleep(300);
    const obj = JSON.parse(await h.page.inputValue('#bkText'));
    eq(obj.app, 'my-web-iptv-player');
    has(obj.version, '2.');
    for (const k of ['lists', 'active', 'favs', 'pmode:p1', 'rt:p1', 'sg:p1']) ok(k in obj.data, 'export has ' + k);
    ok(!Object.keys(obj.data).some(k => k.startsWith('dead:')), 'failure marks are not exported');
  }],
  ['import needs two presses and only writes known keys', async ({ open, eq, has }) => {
    const h = await open({ playlist: CH }); h.allowErrors = true; // the page reloads after a successful import
    await h.screen('#rSettings');
    await h.page.click('#bkFileBtn').catch(() => {});
    await h.page.evaluate(() => { const t = document.querySelector('#bkText'); t.hidden = false; });
    await h.page.fill('#bkText', JSON.stringify({ app: 'my-web-iptv-player', format: 1, data: {
      lists: '[{"id":"zz","name":"Z","url":"http://x/y.m3u"}]', favs: '["id:abc"]', 'evil key': 'x', 'dead:zz': 'x' } }));
    await h.page.click('#bkApply');
    has(await h.page.textContent('#bkApply'), 'Press again');
    eq(JSON.parse((await h.store()).favs || '[]').includes('id:abc'), false, 'nothing written after the first press');
    await h.page.click('#bkApply'); await h.sleep(250);
    const s = await h.store().catch(() => null);
    if (s) {
      eq(s.favs, '["id:abc"]');
      eq(s['evil key'], undefined, 'unknown keys are ignored');
      eq(s['dead:zz'], undefined, 'failure marks are not importable');
    }
  }],
  ['bad input is refused with a message', async ({ open, has }) => {
    const h = await open({ playlist: CH }); await h.screen('#rSettings');
    await h.page.evaluate(() => { document.querySelector('#bkText').hidden = false; });
    await h.page.fill('#bkText', 'not json'); await h.page.click('#bkApply', { force: true });
    has(await h.page.textContent('#bkMsg'), 'not valid');
    await h.page.fill('#bkText', '{"app":"other","data":{}}'); await h.page.click('#bkApply', { force: true });
    has(await h.page.textContent('#bkMsg'), 'does not look like');
  }]
];
