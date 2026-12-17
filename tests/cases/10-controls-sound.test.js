'use strict';
const CH = [
  { name: 'Alpha', id: 'Alpha.pt', group: 'G', url: 'http://a1.example/alpha' },
  { name: 'Beta', id: 'Beta.pt', group: 'G', url: 'http://b1.example/beta' }
];
const fullscreen = async h => {
  await h.all(); await h.clickRow('Alpha'); await h.sleep(1500); await h.emitVideo('playing'); await h.sleep(200);
  await h.page.dblclick('#pbox'); await h.sleep(300);
};
const ops = async (h, op) => (await h.calls('video.send')).filter(c => c.args[0] === op);

module.exports = [
  ['native streams open with the sound state (on by default, volume 1)', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500);
    const o = (await h.calls('video.open'))[0].args[3];
    eq(o.muted, false); eq(o.volume, 1);
  }],
  ['bar: pause button pauses and resumes the shared native stream', async ({ open, eq, has }) => {
    const h = await open({ playlist: CH }); await fullscreen(h);
    await h.page.click('#fPause'); await h.sleep(200);
    eq((await ops(h, 'pause')).length, 1); has(await h.page.getAttribute('#fPause', 'title'), 'Play');
    await h.page.click('#fPause'); await h.sleep(200);
    eq((await ops(h, 'play')).length, 1); has(await h.page.getAttribute('#fPause', 'title'), 'Pause');
  }],
  ['bar: sound button mutes, is remembered, and the next stream opens muted', async ({ open, eq, has }) => {
    const h = await open({ playlist: CH }); await fullscreen(h);
    await h.page.click('#fSound'); await h.sleep(200);
    eq((await ops(h, 'muted')).pop().args[1], { m: true }); has(await h.page.getAttribute('#fSound', 'title'), 'Unmute');
    await h.sleep(600); eq((await h.store()).sound, '0');
    await h.page.keyboard.press('ArrowDown'); await h.sleep(1500);
    const o = (await h.calls('video.open')).pop().args[3];
    eq(o.muted, true, 'the new stream keeps the choice');
    await h.page.click('#fSound'); await h.sleep(200);
    eq((await ops(h, 'muted')).pop().args[1], { m: false });
  }],
  ['sound is re-sent when a stream starts playing (switching channels keeps the sound)', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await fullscreen(h);
    await h.page.keyboard.press('ArrowDown'); await h.sleep(1500);
    const before = (await ops(h, 'muted')).length;
    await h.emitVideo('playing'); await h.sleep(200);
    const m = await ops(h, 'muted');
    eq(m.length, before + 1); eq(m.pop().args[1], { m: false });
  }],
  ['bar: exit button leaves fullscreen back to the preview', async ({ open, ok }) => {
    const h = await open({ playlist: CH }); await fullscreen(h);
    await h.page.click('#fExit'); await h.sleep(500);
    ok(await h.page.$eval('#player', p => p.hidden));
  }],
  ['keys: M toggles the sound, Space pauses', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await fullscreen(h);
    await h.page.keyboard.press('m'); await h.sleep(200);
    eq((await ops(h, 'muted')).pop().args[1], { m: true });
    await h.page.keyboard.press(' '); await h.sleep(200);
    eq((await ops(h, 'pause')).length, 1);
  }]
];
module.exports.push(['bar: heart button toggles the favorite of the current channel', async ({ open, eq, ok }) => {
  const h = await open({ playlist: CH }); await fullscreen(h);
  ok(!(await h.page.$eval('#fFav', b => b.classList.contains('on'))));
  await h.page.click('#fFav'); await h.sleep(700);
  ok(await h.page.$eval('#fFav', b => b.classList.contains('on')));
  eq(JSON.parse((await h.store())['favs']).length, 1);
  await h.page.click('#fFav'); await h.sleep(700);
  eq(JSON.parse((await h.store())['favs']).length, 0);
}]);
