'use strict';
const CH = [
  { name: 'Sport TV 1', group: 'PT', url: 'http://a.example/1' },
  { name: 'SPORT.TV 2', group: 'PT', url: 'http://a.example/2' },
  { name: 'Sporttv3', group: 'PT', url: 'http://a.example/3' },
  { name: 'Eurosport', group: 'PT', url: 'http://a.example/4' },
  { name: 'Cinema', group: 'PT', url: 'http://a.example/5' }
];
module.exports = [
  ['typing does not filter until Enter; Enter applies', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.page.fill('#q', 'cinema');
    eq((await h.names()).length, 5, 'nothing filtered yet');
    await h.page.press('#q', 'Enter');
    eq(await h.names(), ['Cinema']);
  }],
  ['the filter button applies, turns into a clear button, and clears', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.page.fill('#q', 'cinema'); await h.page.click('#apply');
    ok(await h.page.$eval('#apply', b => b.classList.contains('on')), 'button shows the applied state');
    await h.page.click('#apply');
    eq(await h.page.inputValue('#q'), '');
    eq((await h.names()).length, 5);
  }],
  ['emptying the box clears the filter', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.page.fill('#q', 'cinema'); await h.page.press('#q', 'Enter');
    await h.page.fill('#q', '');
    eq((await h.names()).length, 5);
  }],
  ['"sport tv 1" style searches ignore spaces and punctuation', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.page.fill('#q', 'sport tv 2'); await h.page.press('#q', 'Enter');
    eq(await h.names(), ['SPORT.TV 2']);
    await h.page.fill('#q', 'sporttv3'); await h.page.press('#q', 'Enter');
    eq(await h.names(), ['Sporttv3']);
  }],
  ['/regex/ searches use a raw regular expression', async ({ open, eq }) => {
    const h = await open({ playlist: CH }); await h.all();
    await h.page.fill('#q', '/^euro/'); await h.page.press('#q', 'Enter');
    eq(await h.names(), ['Eurosport']);
  }],
  ['placeholder text', async ({ open, eq }) => {
    const h = await open({ playlist: CH });
    eq(await h.page.getAttribute('#q', 'placeholder'), 'Search Channels & Program Guide');
  }]
];
