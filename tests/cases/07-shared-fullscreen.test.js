'use strict';
const CH = [
  { name: 'Alpha', group: 'G', url: 'http://a.example/alpha.m3u8' },
  { name: 'Beta', group: 'G', url: 'http://a.example/beta.m3u8' },
  { name: 'Gamma', group: 'G', url: 'http://a.example/gamma.m3u8' }
];
const sends = async h => (await h.calls('video.send')).map(c => c.args);
module.exports = [
  ['double click on the preview goes fullscreen on the SAME native session', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500); await h.emitVideo('playing'); await h.sleep(200);
    await h.page.dblclick('#pbox'); await h.sleep(300);
    eq((await h.calls('video.open')).length, 1, 'no second video session');
    const s = await sends(h);
    ok(s.some(a => a[0] === 'fullscreen' && a[1].on === true), 'host window asked to go fullscreen');
    ok(s.some(a => a[0] === 'zoom' && a[1].s === 1), 'picture un-zoomed');
    ok(await h.page.$eval('#player', p => !p.hidden), 'fullscreen layer shown');
  }],
  ['double click on the fullscreen picture returns to the preview without reconnecting', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500); await h.emitVideo('playing'); await h.sleep(200);
    await h.page.dblclick('#pbox'); await h.sleep(300);
    await h.page.dblclick('#player'); await h.sleep(600);
    const s = await sends(h);
    ok(s.some(a => a[0] === 'fullscreen' && a[1].on === false), 'host fullscreen turned off');
    eq((await h.calls('video.close')).length, 0, 'the session was kept');
    eq((await h.calls('video.open')).length, 1);
    ok(await h.page.$eval('#player', p => p.hidden), 'fullscreen layer hidden');
  }],
  ['the host leaving fullscreen on its own closes the fullscreen view', async ({ open, ok }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500); await h.emitVideo('playing'); await h.sleep(200);
    await h.page.dblclick('#pbox'); await h.sleep(300);
    await h.emitVideo('fullscreen', { on: false }); await h.sleep(300);
    ok(await h.page.$eval('#player', p => p.hidden));
  }],
  ['Down/Up arrows change channel: old stream closed at once, the next opens after the pause', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500); await h.emitVideo('playing'); await h.sleep(200);
    await h.page.dblclick('#pbox'); await h.sleep(300);
    await h.page.keyboard.press('ArrowDown'); await h.sleep(150);
    eq((await h.calls('video.close')).length, 1, 'closed immediately');
    eq((await h.calls('video.open')).length, 1, 'not opened yet');
    await h.sleep(700);
    const o = await h.calls('video.open');
    eq(o.length, 2); eq(o[1].args[0], 'http://a.example/beta.m3u8');
  }],
  ['pressing the arrows quickly only connects to the last channel', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500); await h.emitVideo('playing'); await h.sleep(200);
    await h.page.dblclick('#pbox'); await h.sleep(300);
    await h.page.keyboard.press('ArrowDown'); await h.page.keyboard.press('ArrowDown'); await h.sleep(1000);
    const o = await h.calls('video.open');
    eq(o.length, 2); eq(o[1].args[0], 'http://a.example/gamma.m3u8');
  }],
  ['the preview box itself has no buttons', async ({ open, eq }) => {
    const h = await open({ playlist: CH });
    eq(await h.page.$$eval('#pbox button', b => b.length), 0);
  }]
];
