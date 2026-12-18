'use strict';
// A source that fails in fullscreen moves on to the next one by itself; the arrows still pick a source by hand.
const CH = [
  { name: 'Alpha', id: 'Alpha.pt', group: 'G', url: 'http://a1.example/alpha' },
  { name: 'Alpha', id: 'Alpha.pt', group: 'G', url: 'http://a2.example/alpha' },
  { name: 'Alpha', id: 'Alpha.pt', group: 'G', url: 'http://a3.example/alpha' },
  { name: 'Beta', id: 'Beta.pt', group: 'G', url: 'http://b1.example/beta' }
];
const opens = async h => (await h.calls('video.open')).map(c => c.args[0]);
const fullscreen = async h => {
  await h.all(); await h.clickRow('Alpha'); await h.sleep(1500); await h.emitVideo('playing'); await h.sleep(200);
  await h.page.dblclick('#pbox'); await h.sleep(300);
};
module.exports = [
  ['shared fullscreen: an error on source 1 opens source 2 by itself, and source 3 after another error', async ({ open, eq, has }) => {
    const h = await open({ playlist: CH }); await fullscreen(h);
    await h.emitVideo('error', { message: 'stream ended' }); await h.sleep(1600);
    eq(await opens(h), ['http://a1.example/alpha', 'http://a2.example/alpha']);
    has(await h.page.textContent('#fSrc'), 'Stream #2/3');
    await h.emitVideo('error', { message: 'stream ended' }); await h.sleep(1600);
    eq((await opens(h)).pop(), 'http://a3.example/alpha');
    has(await h.page.textContent('#fSrc'), 'Stream #3/3');
  }],
  ['fullscreen opened without a preview: a failing source moves on too', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.page.dblclick('.row:has-text("Alpha")'); await h.sleep(1500);
    eq((await opens(h)).length, 1);
    await h.emitVideo('error', { message: 'refused' }); await h.sleep(1600);
    eq((await opens(h)).pop(), 'http://a2.example/alpha');
  }],
  ['when every source failed it stops with a message (no endless loop)', async ({ open, eq, has, ok }) => {
    const h = await open({ playlist: CH }); await fullscreen(h);
    for (let i = 0; i < 4; i++) { await h.emitVideo('error', { message: 'down' }); await h.sleep(1300); }
    eq(await opens(h), ['http://a1.example/alpha', 'http://a2.example/alpha', 'http://a3.example/alpha'], 'each source opened once');
    has(await h.page.textContent('#msg'), 'Playback failed');
  }],
  ['a source that plays clears the failures: arrows still work and a single-source channel is only marked once', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH }); await fullscreen(h);
    await h.emitVideo('error', { message: 'x' }); await h.sleep(1600); await h.emitVideo('playing'); await h.sleep(200);
    await h.page.keyboard.press('ArrowLeft'); await h.sleep(1600);
    eq((await opens(h)).pop(), 'http://a1.example/alpha', 'manual previous source');
    await h.page.keyboard.press('ArrowDown'); await h.sleep(1600); // Beta has one source
    await h.emitVideo('error', { message: 'x' }); await h.sleep(1600);
    await h.sleep(700);
    const dead = JSON.parse((await h.store())['dead:p1'] || '{}');
    eq((dead['http://b1.example/beta'] || { n: 0 }).n, 1, 'one failure counted once');
  }]
];
