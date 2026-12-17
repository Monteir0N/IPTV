'use strict';
const fs = require('fs');
const { FILE } = require('../lib/host');
const SRC = fs.readFileSync(FILE, 'utf8');
const CH = [
  { name: 'Sport TV 1 HD', id: 'SportTV1.pt', group: 'Portugal', url: 'http://a.example/s1.m3u8' },
  { name: 'RTP 1', group: 'Portugal', url: 'http://a.example/rtp1.m3u8' },
  { name: 'CNN', id: 'CNN.us', group: 'News', url: 'http://a.example/cnn.m3u8' }
];

module.exports = [
  ['page starts without errors and lists the channels', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH });
    await h.all();
    eq(await h.names(), ['CNN', 'RTP 1', 'Sport TV 1 HD'], 'channels are sorted A-Z');
    const g = await h.groups();
    ok(g.some(x => x.startsWith('Portugal') && x.includes('2')), 'group Portugal shows 2 channels: ' + g.join(' / '));
  }],
  ['version is shown in Settings', async ({ open, has }) => {
    const h = await open({ playlist: CH });
    await h.screen('#rSettings');
    has(await h.page.textContent('#verFull'), '2.');
  }],
  ['channel numbers restart at 1 inside each group', async ({ open, eq }) => {
    const h = await open({ playlist: CH });
    await h.page.click('#groups .grp:has-text("Portugal")'); await h.sleep(250);
    eq(await h.page.$$eval('#list .row .num', n => n.map(x => x.textContent)), ['1', '2']);
  }],
  ['name key (norm): same channel written differently gives the same key', async ({ eq }) => {
    const line = SRC.match(/const norm = s => .*;/g)[0];
    const norm = eval('(' + line.replace('const norm = ', '').replace(/;$/, '') + ')');
    eq(norm('PT: Sport TV 1 HD'), 'sporttv1');
    eq(norm('sport.tv 1'), 'sporttv1');
    eq(norm('SPORT TV1 (720p)'), 'sporttv1');
    eq(norm('UK - BBC One [Geo-blocked]'), 'bbcone');
    eq(norm('Sport TV (2)'), 'sporttv2', 'a number in brackets is kept');
    eq(norm('Sky - Sports'), 'skysports', 'Sky is not a country code');
    eq(norm('MTV - Hits'), 'mtvhits');
  }],
  ['the two copies of norm (page and EPG worker) are identical', async ({ eq }) => {
    const all = SRC.match(/const norm = s => .*;/g);
    eq(all.length, 2, 'expected exactly two copies');
    eq(all[0], all[1]);
  }]
];
