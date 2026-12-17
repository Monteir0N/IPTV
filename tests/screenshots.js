'use strict';
// Makes the README screenshots from the fake host:  NODE_PATH=$(npm root -g) node tests/screenshots.js   (writes docs/*.png)
const { chromium } = require('playwright'), host = require('./lib/host.js'), fs = require('fs'), path = require('path');
const out = path.join(__dirname, '..', 'docs'); fs.mkdirSync(out, { recursive: true });
const stamp = d => new Date(d).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000', now = Date.now();
const names = { News: ['News One', 'News World', 'Daily Brief'], Sports: ['Sports 1', 'Sports 2', 'Match Day'], Movies: ['Cinema Gold', 'Film Night'] };
const playlist = [], progs = [], chans = [];
for (const [g, list] of Object.entries(names)) list.forEach(n => {
  const id = n.replace(/\W/g, '') + '.xx'; playlist.push({ name: n, id, group: g, url: 'http://s.example/' + id }); chans.push(id);
  progs.push(`<programme start="${stamp(now - 3000e3)}" stop="${stamp(now + 780e3)}" channel="${id}"><title>Live: ${n} special</title></programme><programme start="${stamp(now + 780e3)}" stop="${stamp(now + 5400e3)}" channel="${id}"><title>Next up on ${n}</title></programme>`);
});
const XML = '<?xml version="1.0"?><tv>' + chans.map(i => `<channel id="${i}"><display-name>${i.split('.')[0]}</display-name></channel>`).join('') + progs.join('') + '</tv>';
(async () => {
  const browser = await chromium.launch();
  const h = await host.open(browser, { playlist, epg: XML, caps: ['video', 'clientFetch'], width: 1300, height: 720 });
  await h.waitFor(() => /\/\d/.test(document.querySelector('#groups').textContent), null, 10000);
  await h.all(); await h.clickRow('Sports 1'); await h.sleep(1500); await h.emitVideo('playing'); await h.sleep(300);
  await h.page.screenshot({ path: path.join(out, 'browse.png') });
  await h.page.dblclick('#pbox'); await h.sleep(600);
  await h.page.setViewportSize({ width: 1100, height: 420 }); await h.sleep(300);
  await h.page.screenshot({ path: path.join(out, 'fullscreen-bar.png') });
  await browser.close(); process.exit(0);
})();
