'use strict';
const { open: _o } = require('../lib/host');
const stamp = d => new Date(d).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
const now = Date.now();
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<tv>
 <channel id="SportTV1.pt"><display-name>Sport TV 1</display-name></channel>
 <channel id="g2"><display-name>Eurosport PT</display-name></channel>
 <channel id="g3"><display-name>Cinema</display-name></channel>
 <channel id="skip"><display-name>Nobody wants this</display-name></channel>
 <programme start="${stamp(now - 3600e3)}" stop="${stamp(now + 3600e3)}" channel="SportTV1.pt"><title>Live match &amp; more</title><desc><![CDATA[Desc <1>]]></desc></programme>
 <programme start="${stamp(now + 3600e3)}" stop="${stamp(now + 7200e3)}" channel="SportTV1.pt"><title>Next show</title></programme>
 <programme start="${stamp(now - 3600e3)}" stop="${stamp(now + 3600e3)}" channel="g2"><title>Euro now</title></programme>
 <programme start="${stamp(now - 3600e3)}" stop="${stamp(now + 3600e3)}" channel="g3"><title>Film now</title></programme>
 <programme start="${stamp(now - 3600e3)}" stop="${stamp(now + 3600e3)}" channel="skip"><title>Skipped</title></programme>
</tv>`;
const CH = [
  { name: 'Sport TV 1 HD', id: 'SportTV1.pt', group: 'PT', url: 'http://a.example/1' },   // matches by tvg-id
  { name: 'PT: Eurosport', group: 'PT', url: 'http://a.example/2' },                       // by cleaned name (guide says "Eurosport PT"? no: via tvg-name)
  { name: 'Mystery', tvgName: 'Eurosport PT', group: 'PT', url: 'http://a.example/3' },     // by tvg-name
  { name: 'CINEMA (HD)', group: 'PT', url: 'http://a.example/4' },                          // by cleaned name
  { name: 'No guide', group: 'PT', url: 'http://a.example/5' }
];
module.exports = [
  ['parseXmltv keeps wanted channels, decodes text and drops the rest', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH });
    const r = await h.page.evaluate(async ([xml, lo, hi]) => {
      const buf = new TextEncoder().encode(xml);
      const out = await parseXmltv(buf, lo, hi, { ids: ['sporttv1.pt'], names: ['cinema'] }, false);
      return { ids: out.ids, prog: [...out.prog].map(([id, a]) => [id, a.map(x => x[2])]) };
    }, [XML, now - 2 * 3600e3, now + 48 * 3600e3]);
    ok(r.ids.includes('SportTV1.pt') && r.ids.includes('g3') && !r.ids.includes('skip'), 'ids: ' + r.ids);
    const m = new Map(r.prog);
    eq(m.get('SportTV1.pt'), ['Live match & more', 'Next show']);
    eq(m.has('skip'), false);
  }],
  ['channels are matched by tvg-id, cleaned name and tvg-name; group counts show total/matched', async ({ open, eq, ok }) => {
    // the stub has no streamProxy, so the app downloads the guide through the bridge (route 3)
    const h = await open({ playlist: CH, epg: XML, caps: ['video', 'clientFetch'] });
    await h.waitFor(() => /Total\s*:\s*5\/\d/.test(document.querySelector('#groups').textContent), null, 10000);
    const g = (await h.groups()).find(x => x.startsWith('PT'));
    ok(/Total : 5\/3\b/.test(g), 'expected 3 of 5 matched, got: ' + g);
    ok(await h.page.$eval('#groups .grp:not(.on) small .eg', e => getComputedStyle(e).color !== getComputedStyle(e.parentElement).color), 'matched number is coloured');
  }],
  ['the guide panel shows what is on now and next', async ({ open, has }) => {
    const h = await open({ playlist: CH, epg: XML, caps: ['video', 'clientFetch'] });
    await h.waitFor(() => /\/\d/.test(document.querySelector('#groups').textContent), null, 10000);
    await h.all(); await h.clickRow('Sport TV 1 HD'); await h.sleep(500);
    const t = await h.page.textContent('#epgp');
    has(t, 'Live match & more'); has(t, 'Next show');
  }]
];
