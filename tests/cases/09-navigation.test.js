'use strict';
const stamp = d => new Date(d).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
const now = Date.now();
const XML = `<?xml version="1.0"?><tv>
 <channel id="Gamma.pt"><display-name>Gamma</display-name></channel>
 <programme start="${stamp(now - 1800e3)}" stop="${stamp(now + 1800e3)}" channel="Gamma.pt"><title>Evening news</title></programme>
 <programme start="${stamp(now + 1800e3)}" stop="${stamp(now + 5400e3)}" channel="Gamma.pt"><title>The film</title></programme></tv>`;
const CH = [
  { name: 'Alpha', id: 'Alpha.pt', group: 'G', url: 'http://a1.example/alpha' },
  { name: 'Alpha', id: 'Alpha.pt', group: 'G', url: 'http://a2.example/alpha' },
  { name: 'Alpha', id: 'Alpha.pt', group: 'G', url: 'http://a3.example/alpha' },
  { name: 'Beta', id: 'Beta.pt', group: 'G', url: 'http://b1.example/beta' },
  { name: 'Gamma', id: 'Gamma.pt', group: 'G', url: 'http://g1.example/gamma' }
];
const opens = async h => (await h.calls('video.open')).map(c => c.args[0]);
const fullscreen = async h => { // preview Alpha, then enter fullscreen on the same session
  await h.all(); await h.clickRow('Alpha'); await h.sleep(1500); await h.emitVideo('playing'); await h.sleep(200);
  await h.page.dblclick('#pbox'); await h.sleep(300);
};

module.exports = [
  ['preview: a merged channel shows its source and the arrows switch it (remembered)', async ({ open, eq, has, ok }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500);
    has(await h.page.textContent('#psTxt'), 'Source 1/3');
    await h.page.click('#psNext'); await h.sleep(1500);
    eq(await opens(h), ['http://a1.example/alpha', 'http://a2.example/alpha']);
    has(await h.page.textContent('#psTxt'), 'Source 2/3');
    await h.sleep(600);
    eq(Object.values(JSON.parse((await h.store())['sp:p1'])), ['http://a2.example/alpha'], 'the pick is saved');
    const again = await open({ playlist: CH, store: await h.store() }); await again.all();
    await again.clickRow('Alpha'); await again.sleep(1500);
    eq((await opens(again))[0], 'http://a2.example/alpha', 'the picked source comes first next time');
  }],
  ['preview: single-source channels show no source row', async ({ open, ok }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.clickRow('Beta'); await h.sleep(300);
    ok(await h.page.$eval('#psrc', e => e.hidden));
  }],
  ['preview: "wrong channel" marks the source failing for good and moves on', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500);
    await h.page.click('#psBad'); await h.sleep(1500); await h.sleep(600);
    eq((await opens(h))[1], 'http://a2.example/alpha');
    eq(JSON.parse((await h.store())['dead:p1'])['http://a1.example/alpha'].n, 2);
  }],
  ['fullscreen bar: number, name, source, buttons', async ({ open, eq, has, ok }) => {
    const h = await open({ playlist: CH });
    await fullscreen(h);
    ok(await h.page.$eval('#fbar', b => !b.hidden && !b.classList.contains('hide')), 'bar visible on open');
    eq(await h.page.textContent('#fNum'), '1'); eq(await h.page.textContent('#fName'), 'Alpha');
    has(await h.page.textContent('#fSrc'), 'Stream #1/3');
    eq(await h.page.$$eval('#fbar .fbtns button', b => b.length), 7);
  }],
  ['fullscreen bar hides by itself and comes back on mouse move; double click on it does not close', async ({ open, ok }) => {
    const h = await open({ playlist: CH });
    await fullscreen(h);
    await h.sleep(5200);
    ok(await h.page.$eval('#fbar', b => b.classList.contains('hide')), 'hidden after a few seconds');
    await h.page.mouse.move(300, 300); await h.page.mouse.move(320, 310); await h.sleep(300);
    ok(await h.page.$eval('#fbar', b => !b.classList.contains('hide')), 'back on mouse move');
    await h.page.dblclick('#fNum'); await h.sleep(300);
    ok(await h.page.$eval('#player', p => !p.hidden), 'still fullscreen');
  }],
  ['fullscreen bar: now and next from the guide', async ({ open, has, ok }) => {
    const h = await open({ playlist: CH, epg: XML, caps: ['video', 'clientFetch'] });
    await h.waitFor(() => /\/\d/.test(document.querySelector('#groups').textContent), null, 10000);
    await h.all(); await h.clickRow('Gamma'); await h.sleep(1500); await h.emitVideo('playing'); await h.sleep(200);
    await h.page.dblclick('#pbox'); await h.sleep(300);
    const t = await h.page.textContent('#fEpg');
    has(t, 'Evening news'); has(t, 'The film'); has(t, 'min left'); ok(await h.page.$eval('#fEpg .fprog', b => !b.hidden && parseFloat(b.firstChild.style.width) > 0), 'progress bar');
  }],
  ['fullscreen: Right/Left arrows and the Source buttons switch source', async ({ open, eq, has }) => {
    const h = await open({ playlist: CH });
    await fullscreen(h);
    await h.page.keyboard.press('ArrowRight'); await h.sleep(900);
    eq((await opens(h))[1], 'http://a2.example/alpha');
    has(await h.page.textContent('#fSrc'), 'Stream #2/3');
    await h.page.click('#fSrcPrev'); await h.sleep(900);
    eq((await opens(h))[2], 'http://a1.example/alpha');
  }],
  ['fullscreen: channel buttons and the channel list', async ({ open, eq, has, ok }) => {
    const h = await open({ playlist: CH });
    await fullscreen(h);
    await h.page.click('#fChNext'); await h.sleep(900);
    eq((await opens(h))[1], 'http://b1.example/beta'); eq(await h.page.textContent('#fName'), 'Beta');
    await h.page.click('#fListBtn'); await h.sleep(200);
    ok(await h.page.$eval('#fList', l => !l.hidden), 'list shown');
    eq(await h.page.$$eval('#fList button', b => b.map(x => x.textContent.replace(/\s+/g, ' '))), ['1 Alpha', '2 Beta', '3 Gamma']);
    await h.page.click('#fList button:has-text("Gamma")'); await h.sleep(900);
    eq((await opens(h))[2], 'http://g1.example/gamma');
    ok(await h.page.$eval('#fList', l => l.hidden), 'list closes after a choice');
  }],
  ['fullscreen: Enter opens the channel list', async ({ open, ok }) => {
    const h = await open({ playlist: CH });
    await fullscreen(h);
    await h.page.keyboard.press('Enter'); await h.sleep(200);
    ok(await h.page.$eval('#fList', l => !l.hidden));
  }],
  ['fullscreen: Wrong marks the source and switches', async ({ open, eq }) => {
    const h = await open({ playlist: CH });
    await fullscreen(h);
    await h.page.click('#fWrong'); await h.sleep(900);
    eq((await opens(h))[1], 'http://a2.example/alpha');
    await h.sleep(600);
    eq(JSON.parse((await h.store())['dead:p1'])['http://a1.example/alpha'].n, 2);
  }]
];
