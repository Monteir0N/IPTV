'use strict';
const CH = [{ name: 'Alpha', id: 'Alpha.pt', group: 'G', url: 'http://a1.example/alpha' }, { name: 'Beta', id: 'Beta.pt', group: 'G', url: 'http://b1.example/beta' }];
const opens = async h => (await h.calls('video.open')).map(c => c.args[0]);
module.exports = [
  ['rail: Manage playlists holds only playlist actions, Settings holds the rest (above Player)', async ({ open, ok, eq }) => {
    const h = await open({ playlist: CH });
    const order = await h.page.$$eval('#rail button', b => b.map(x => x.id));
    ok(order.indexOf('rSettings') === order.indexOf('rPlayer') - 1, 'Settings directly above Player');
    await h.screen('#rSet');
    ok(await h.page.$eval('#setup', e => !e.hidden && !!e.querySelector('#addPl') && !e.querySelector('#mergeBtn') && !e.querySelector('#bkExport')));
    await h.screen('#rSettings');
    ok(await h.page.$eval('#vSettings', e => !e.hidden && !!e.querySelector('#mergeBtn') && !!e.querySelector('#bkExport') && !!e.querySelector('#autoEngBtn')));
    ok(await h.page.$eval('#setup', e => e.hidden));
  }],
  ['automatic switch is off by default and can be turned on (saved)', async ({ open, eq, has }) => {
    const h = await open({ playlist: CH }); await h.screen('#rSettings');
    has(await h.page.textContent('#autoEngBtn'), 'Off');
    await h.page.click('#autoEngBtn'); await h.sleep(400);
    has(await h.page.textContent('#autoEngBtn'), 'On'); eq((await h.store()).autoeng, '1');
  }],
  ['codec error with the switch on: native preview fails -> hls.js is tried and remembered for the channel', async ({ open, eq, ok, has }) => {
    const h = await open({ playlist: CH, store: { autoeng: '1' }, hls: true }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500);
    eq((await opens(h)).length, 1, 'native tried first');
    await h.emitVideo('error', { message: 'unsupported codec' }); await h.sleep(1500);
    ok((await h.page.evaluate(() => (window.__hls || []).length)) >= 1, 'hls.js started after the switch');
  }],
  ['without the switch a codec error does not start hls.js', async ({ open, eq }) => {
    const h = await open({ playlist: CH, hls: true }); await h.all();
    await h.clickRow('Alpha'); await h.sleep(1500);
    await h.emitVideo('error', { message: 'unsupported codec' }); await h.sleep(1500);
    eq(await h.page.evaluate(() => (window.__hls || []).length), 0);
  }]
];
module.exports.push(['Manage playlists, the list bar and Settings toggle their panel; Settings is in the bottom group', async ({ open, ok }) => {
  const h = await open({ playlist: CH });
  const hidden = id => h.page.$eval(id, e => e.hidden);
  await h.page.click('#rSet'); ok(!(await hidden('#setup'))); await h.page.click('#rSet'); ok(await hidden('#setup'), 'rail button hides it');
  await h.page.click('#curList'); ok(!(await hidden('#setup'))); await h.page.click('#curList'); ok(await hidden('#setup'), 'list bar hides it');
  await h.page.click('#rSettings'); ok(!(await hidden('#vSettings'))); await h.page.click('#rSettings'); ok(await hidden('#vSettings'));
  const y = id => h.page.$eval(id, e => e.getBoundingClientRect().top);
  const [s, p, l, r] = [await y('#rSettings'), await y('#rPlayer'), await y('#rLog'), await y('#rReload')];
  ok(r < s && s < p && p < l, 'Settings, Player, Log are the bottom group');
  ok(s - r > 100, 'a gap separates Settings from the upper buttons');
}]);
