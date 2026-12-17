'use strict';
const CH = [
  { name: 'Sport TV 1 HD', id: 'SportTV1.pt', group: 'PT', url: 'http://a.example/s1.m3u8' },
  { name: 'PT: Sport TV 1', id: 'SportTV1.pt', group: 'PT', url: 'http://b.example/s1.m3u8' },
  { name: 'Sport TV 1 SD', id: 'SportTV1.pt', group: 'PT', url: 'http://c.example/s1.m3u8' },
  { name: 'Alpha', id: 'Gen', group: 'PT', url: 'http://a.example/alpha.m3u8' },
  { name: 'Beta', id: 'Gen', group: 'PT', url: 'http://a.example/beta.m3u8' }
];
const opens = async h => (await h.calls('video.open')).map(c => c.args[0]);

module.exports = [
  ['same id AND same cleaned name merge into one row; different names sharing an id do not', async ({ open, eq, has }) => {
    const h = await open({ playlist: CH }); await h.all();
    eq(await h.names(), ['Alpha', 'Beta', 'Sport TV 1 HD']);
    const rows = await h.rows();
    has(rows[2].text, '×3');
    has(await h.log(), '2 sources merged');
  }],
  ['merging can be switched off and on without reloading', async ({ open, eq }) => {
    const h = await open({ playlist: CH });
    await h.screen('#rSettings'); await h.page.click('#mergeBtn'); await h.all();
    eq((await h.names()).length, 5);
    await h.screen('#rSettings'); await h.page.click('#mergeBtn'); await h.all();
    eq((await h.names()).length, 3);
    eq((await h.store()).merge, '1');
  }],
  ['sources already marked failing are tried last', async ({ open, eq }) => {
    const h = await open({ playlist: CH, store: { 'dead:p1': JSON.stringify({ 'http://a.example/s1.m3u8': { n: 2, t: 1 } }) } });
    await h.all(); await h.clickRow('Sport TV 1 HD'); await h.sleep(1500);
    eq((await opens(h))[0], 'http://b.example/s1.m3u8');
  }],
  ['when the source fails the next one is opened, and the one that plays becomes first', async ({ open, eq, has }) => {
    const h = await open({ playlist: CH, store: { 'dead:p1': JSON.stringify({ 'http://a.example/s1.m3u8': { n: 2, t: 1 } }) } });
    await h.all(); await h.clickRow('Sport TV 1 HD'); await h.sleep(1500);
    await h.emitVideo('error', { message: 'boom' }); await h.sleep(1500);
    eq(await opens(h), ['http://b.example/s1.m3u8', 'http://c.example/s1.m3u8']);
    has((await h.rows())[2].text, 'backup 2');
    await h.emitVideo('playing'); await h.sleep(300);
    const dead = JSON.parse((await h.store())['dead:p1']);
    eq(dead['http://b.example/s1.m3u8'].n, 1, 'the source that failed is counted once');
    eq(dead['http://c.example/s1.m3u8'], undefined, 'the source that played is clean');
    has((await h.rows())[2].text, '×3'); eq((await h.rows())[2].text.includes('backup'), false);
  }],
  ['a single-source channel that fails is counted, not retried', async ({ open, eq }) => {
    const h = await open({ playlist: CH });
    await h.all(); await h.clickRow('Alpha'); await h.sleep(1500);
    await h.emitVideo('error', { message: 'boom' }); await h.sleep(1500);
    eq((await opens(h)).length, 1, 'native mode makes one attempt');
    eq(JSON.parse((await h.store())['dead:p1'])['http://a.example/alpha.m3u8'].n, 1);
  }],
  ['two failures dim the channel; hide and clear work', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH, store: { 'dead:p1': JSON.stringify({ 'http://a.example/alpha.m3u8': { n: 2, t: 1 } }) } });
    await h.all();
    ok((await h.rows())[0].dead, 'Alpha is dimmed');
    await h.screen('#rSettings'); await h.page.click('#hideDeadBtn'); await h.all();
    eq(await h.names(), ['Beta', 'Sport TV 1 HD'], 'failing channel hidden');
    await h.screen('#rSettings'); await h.page.click('#clearDead'); await h.all();
    eq((await h.names()).length, 3);
    await h.sleep(700); // the marks are saved 0.5 s after the last change
    eq(JSON.parse((await h.store())['dead:p1'] || '{}'), {});
  }]
];
