'use strict';
const CH = [
  { name: 'Sport TV 1', id: 'SportTV1.pt', group: 'PT', url: 'http://new.example/s1.m3u8' },
  { name: 'RTP 1', group: 'PT', url: 'http://new.example/rtp1.m3u8' },
  { name: 'Other', id: 'Other.pt', group: 'PT', url: 'http://new.example/o.m3u8' }
];
module.exports = [
  ['old URL favorites are converted to stable keys', async ({ open, eq }) => {
    const h = await open({ playlist: CH, store: { favs: JSON.stringify(['http://new.example/rtp1.m3u8']) } });
    const favs = JSON.parse((await h.store()).favs);
    eq(favs, ['nm:pt|rtp1']);
    await h.all();
    eq((await h.groups()).find(g => g.includes('Favorites')).replace(/\s/g, ''), '♥FavoritesTotal:1');
  }],
  ['hearting stores the tvg-id key (or group+name without one)', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await h.all();
    const hearts = await h.page.$$('#list .heart');            // A-Z: Other, RTP 1, Sport TV 1
    await hearts[0].click(); await hearts[2].click(); await h.sleep(150);
    eq(JSON.parse((await h.store()).favs).sort(), ['id:other.pt', 'id:sporttv1.pt']);
    await hearts[0].click(); await h.sleep(150);
    eq(JSON.parse((await h.store()).favs), ['id:sporttv1.pt'], 'un-hearting removes the key');
  }],
  ['a favorite survives a changed stream link', async ({ open, eq, ok }) => {
    const first = await open({ playlist: CH, store: { favs: JSON.stringify(['id:sporttv1.pt']) } });
    const moved = CH.map(c => Object.assign({}, c, { url: c.url.replace('new.example', 'moved.example') }));
    const second = await open({ playlist: moved, store: { favs: (await first.store()).favs } });
    await second.screen('#rFav');
    eq(await second.names(), ['Sport TV 1']);
  }],
  ['the app opens on Favorites when there are any', async ({ open, eq }) => {
    const h = await open({ playlist: CH, store: { favs: JSON.stringify(['id:other.pt']) } });
    eq(await h.names(), ['Other']);
  }]
];
