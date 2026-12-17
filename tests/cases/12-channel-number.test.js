'use strict';
const CH = ['Alpha', 'Beta', 'Gamma', 'Delta'].map((n, i) => ({ name: n, id: n + '.pt', group: 'G', url: 'http://h' + i + '.example/' + n }));
const opens = async h => (await h.calls('video.open')).map(c => c.args[0]);
const fullscreen = async h => {
  await h.all(); await h.clickRow('Alpha'); await h.sleep(1500); await h.emitVideo('playing'); await h.sleep(200);
  await h.page.dblclick('#pbox'); await h.sleep(300);
};
module.exports = [
  ['typing a number shows the channel and opens it after a short pause', async ({ open, eq, has, ok }) => {
    const h = await open({ playlist: CH }); await fullscreen(h);
    await h.page.keyboard.press('3'); await h.sleep(150);
    ok(await h.page.$eval('#fDial', e => !e.hidden)); eq(await h.page.textContent('#fDial b'), '3');
    ok((await h.page.textContent('#fDial small')).length > 0, 'shows the channel name');
    await h.sleep(2600);
    ok(await h.page.$eval('#fDial', e => e.hidden), 'overlay gone');
    eq(await h.page.textContent('#fNum'), '3');
    eq((await opens(h)).length, 2, 'the new channel was opened');
  }],
  ['Enter opens at once, Backspace deletes a digit, Escape cancels', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH }); await fullscreen(h);
    await h.page.keyboard.press('2'); await h.page.keyboard.press('Enter'); await h.sleep(900);
    eq(await h.page.textContent('#fNum'), '2');
    await h.page.keyboard.press('1'); await h.page.keyboard.press('4'); await h.page.keyboard.press('Backspace'); await h.sleep(100);
    eq(await h.page.textContent('#fDial b'), '1');
    await h.page.keyboard.press('Escape'); await h.sleep(100);
    ok(await h.page.$eval('#fDial', e => e.hidden)); ok(await h.page.$eval('#player', p => !p.hidden), 'Escape only cancelled the number');
    await h.sleep(1800); eq(await h.page.textContent('#fNum'), '2', 'nothing was opened');
  }],
  ['a number with no channel says so and does nothing', async ({ open, eq, has, ok }) => {
    const h = await open({ playlist: CH }); await fullscreen(h);
    await h.page.keyboard.press('9'); await h.page.keyboard.press('9'); await h.sleep(150);
    has(await h.page.textContent('#fDial small'), 'No channel 99');
    await h.page.keyboard.press('Enter'); await h.sleep(500);
    eq(await h.page.textContent('#fNum'), '1'); eq((await opens(h)).length, 1);
  }]
];
