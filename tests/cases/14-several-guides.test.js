'use strict';
const stamp = d => new Date(d).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
const now = Date.now();
const guide = (id, name, title) => `<?xml version="1.0"?><tv><channel id="${id}"><display-name>${name}</display-name></channel>` +
  `<programme start="${stamp(now - 3600e3)}" stop="${stamp(now + 3600e3)}" channel="${id}"><title>${title}</title></programme></tv>`;
const G1 = guide('one.pt', 'One', 'From guide one'), G2 = guide('two.es', 'Two', 'From guide two');
const G2b = guide('one.pt', 'One', 'Duplicate from guide two') .replace('</tv>', '') + `<channel id="two.es"><display-name>Two</display-name></channel><programme start="${stamp(now - 3600e3)}" stop="${stamp(now + 3600e3)}" channel="two.es"><title>From guide two</title></programme></tv>`;
const CH = [
  { name: 'One', id: 'one.pt', group: 'G', url: 'http://s.example/1' },
  { name: 'Two', id: 'two.es', group: 'G', url: 'http://s.example/2' },
  { name: 'Three', group: 'G', url: 'http://s.example/3' }
];
const caps = ['video', 'clientFetch'];
const matched = h => h.waitFor(() => /Total\s*:\s*3\/\d/.test(document.querySelector('#groups').textContent), null, 10000);
const log = async h => { await h.screen('#rLog'); return h.page.textContent('#vLog'); };
module.exports = [
  ['the EPG field of a playlist may list several addresses: all are loaded and merged', async ({ open, ok, has }) => {
    const h = await open({ playlist: CH, epgs: [G1, G2], caps });
    await matched(h); await h.sleep(500);
    ok(/Total : 3\/2\b/.test((await h.groups()).find(x => x.startsWith('G'))), 'both guides matched');
    has(await log(h), '2 of 2 guides');
  }],
  ['the playlist header may list several addresses (url-tvg="a,b"): all are loaded', async ({ open, ok, has }) => {
    const h = await open({ playlist: CH, epgs: [G1, G2], headerEpg: true, caps });
    await matched(h); await h.sleep(500);
    ok(/Total : 3\/2\b/.test((await h.groups()).find(x => x.startsWith('G'))), 'both guides matched');
    has(await log(h), 'EPG sources (2)');
  }],
  ['the first guide wins when two list the same channel', async ({ open, has, ok }) => {
    const h = await open({ playlist: CH, epgs: [G1, G2b], caps });
    await matched(h); await h.all(); await h.clickRow('One'); await h.sleep(500);
    const t = await h.page.textContent('#epgp');
    has(t, 'From guide one'); ok(!t.includes('Duplicate'), 'no duplicate programme');
  }],
  ['a guide that fails does not stop the others (reported in the Log, retried next time)', async ({ open, ok, has, eq }) => {
    const h = await open({ playlist: CH, epgs: [null, G2], caps });
    await h.waitFor(() => /Total\s*:\s*3\/\d/.test(document.querySelector('#groups').textContent), null, 10000); await h.sleep(500);
    ok(/Total : 3\/1\b/.test((await h.groups()).find(x => x.startsWith('G'))), 'the working guide matched its channel');
    const t = await log(h); has(t, '1 of 2 guides'); has(t, 'FAILED');
    await h.sleep(600);
    ok(!!(await h.page.evaluate(() => 1)), 'page alive');
  }]
];
