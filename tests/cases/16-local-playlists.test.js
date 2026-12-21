'use strict';
// 2.25.0: playlists from a file on this device (link on desktop, stored copy elsewhere) or from pasted text.
const CH = [{ name: 'Remote', id: 'R.pt', group: 'G', url: 'http://r1.example/r' }];
const M3U = n => '#EXTM3U\n' + n.map((x, i) => '#EXTINF:-1 group-title="L",' + x + '\nhttp://l.example/' + i + '\n').join('');
const openAdd = async h => { await h.page.click('#rSet'); await h.sleep(200); await h.page.click('#addPl'); await h.sleep(200); };
const lists = async h => JSON.parse((await h.store()).lists);
module.exports = [
  ['pasted text becomes a local copy: channels load, the list says so, Reload reads it again', async ({ open, eq, ok, has }) => {
    const h = await open({ playlist: CH });
    await openAdd(h);
    await h.page.fill('#eText', M3U(['Uno', 'Dos'])); await h.page.click('#eSave'); await h.sleep(900); await h.all();
    eq((await h.names()).length, 2, 'two channels');
    ok((await h.names()).includes('Uno') && (await h.names()).includes('Dos'));
    const l = (await lists(h)).pop(); eq([l.local, l.url, l.fname], ['copy', '', 'pasted text']);
    await h.page.click('#rSet'); await h.sleep(200); has(await h.page.textContent('#plist'), 'Local copy: pasted text');
    has(await h.log(), 'local copy');
    await h.page.click('#rReload'); await h.sleep(800); await h.all();
    ok((await h.names()).includes('Uno'), 'Reload keeps the copy');
  }],
  ['the form refuses an address together with a local playlist, and an empty form', async ({ open, has }) => {
    const h = await open({ playlist: CH }); await openAdd(h);
    await h.page.click('#eSave'); has(await h.page.textContent('#eErr'), 'required');
    await h.page.fill('#eUrl', 'http://x.example/a.m3u'); await h.page.fill('#eText', M3U(['A']));
    await h.page.click('#eSave'); has(await h.page.textContent('#eErr'), 'either');
    await h.page.fill('#eUrl', ''); await h.page.fill('#eText', 'hello');
    await h.page.click('#eSave'); has(await h.page.textContent('#eErr'), 'does not look like a playlist');
  }],
  ['a file chosen in the ordinary file box is kept as a copy and named after the file', async ({ open, eq, ok, has }) => {
    const h = await open({ playlist: CH }); await openAdd(h);
    await h.page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await h.page.setInputFiles('#eFilePick', { name: 'mylist.m3u', mimeType: 'text/plain', buffer: Buffer.from(M3U(['FromFile'])) });
    await h.sleep(300); has(await h.page.textContent('#eLocalInfo'), 'mylist.m3u');
    await h.page.click('#eSave'); await h.sleep(900); await h.all();
    ok((await h.names()).includes('FromFile'));
    const l = (await lists(h)).pop(); eq([l.name, l.local, l.fname], ['mylist', 'copy', 'mylist.m3u']);
  }],
  ['desktop: a linked file is read again on Reload (edits show up); access that needs a click shows a button', async ({ open, eq, ok, has }) => {
    const h = await open({ playlist: CH }); await openAdd(h);
    await h.page.evaluate(() => { // (OPFS does not exist on file://, so the stored link is faked at the IndexedDB level; the app only needs getFile + the permission calls)
      window.__txt = '#EXTM3U\n#EXTINF:-1,Before\nhttp://l.example/1\n'; window.__perm = 'granted'; window.__fhs = {};
      const fh = { name: 'live.m3u', getFile: async () => new File([window.__txt], 'live.m3u'), queryPermission: async () => window.__perm, requestPermission: async () => window.__perm };
      window.__put = async t => { window.__txt = t; };
      const op = IDBObjectStore.prototype.put, og = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.put = function (v, k) { if (typeof k === 'string' && k.startsWith('fh:')) { window.__fhs[k] = v; v = 1; } return op.call(this, v, k); };
      IDBObjectStore.prototype.get = function (k) {
        if (typeof k === 'string' && k.startsWith('fh:') && window.__fhs[k]) { const q = {}; setTimeout(() => { q.result = window.__fhs[k]; q.onsuccess && q.onsuccess(); }, 0); return q; }
        return og.call(this, k);
      };
      window.showOpenFilePicker = async () => [fh];
    });
    await h.page.click('#eFile'); await h.sleep(300); has(await h.page.textContent('#eLocalInfo'), 'link to the file');
    await h.page.click('#eSave'); await h.sleep(900); await h.all();
    ok((await h.names()).includes('Before'));
    eq((await lists(h)).pop().local, 'file');
    await h.page.evaluate(() => window.__put('#EXTM3U\n#EXTINF:-1,After\nhttp://l.example/2\n'));
    await h.page.click('#rReload'); await h.sleep(800); await h.all();
    ok((await h.names()).includes('After') && !(await h.names()).includes('Before'), 'file read again');
    await h.page.evaluate(() => { window.__perm = 'denied'; window.__put('#EXTM3U\n#EXTINF:-1,Newer\nhttp://l.example/3\n'); }); // the next session: the host refuses access
    await h.page.click('#rReload'); await h.sleep(800); await h.all();
    ok((await h.names()).includes('Before'), 'the copy saved when the file was chosen is shown');
    has(await h.log(), 'did not allow access');
    eq((await h.store()).nolink, '1', 'a refusal is remembered');
    await h.page.evaluate(() => { window.__picked = 0; window.showOpenFilePicker = async () => { window.__picked++; throw new Error('x'); }; });
    await h.page.click('#rSet'); await h.sleep(200); await h.page.click('#plist .row:last-child .star'); await h.sleep(200);
    await h.page.click('#eFile'); await h.sleep(200);
    eq(await h.page.evaluate(() => window.__picked), 0, 'no picker once the host refused links');
    await h.page.click('#eCancel'); await h.sleep(200);
    // without a saved copy the app asks for a click instead
    await h.page.evaluate(() => new Promise(r => { const q = indexedDB.open('private-iptv', 1); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); for (const k of Object.keys(window.__fhs)) t.objectStore('kv').delete('pl:' + k.slice(3)); t.oncomplete = r; }; }));
    await h.page.click('#rReload'); await h.sleep(800);
    has(await h.page.textContent('#list'), 'Allow access to the file');
    await h.page.evaluate(() => { window.__perm = 'granted'; });
    await h.page.click('#list button'); await h.sleep(800); await h.all();
    ok((await h.names()).includes('Newer'), 'loads after the click');
  }],
  ['deleting a local playlist removes its stored data', async ({ open, eq, ok }) => {
    const h = await open({ playlist: CH }); await openAdd(h);
    await h.page.fill('#eText', M3U(['Uno'])); await h.page.click('#eSave'); await h.sleep(900);
    const id = (await lists(h)).pop().id;
    ok(await h.page.evaluate(i => new Promise(r => { const q = indexedDB.open('private-iptv', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('pl:' + i); g.onsuccess = () => r(!!g.result); }; }), id), 'stored');
    await h.page.click('#rSet'); await h.sleep(200);
    await h.page.click('#plist .row:last-child .star'); await h.sleep(200);
    await h.page.click('#eDel'); await h.page.click('#eDel'); await h.sleep(600);
    eq(await h.page.evaluate(i => new Promise(r => { const q = indexedDB.open('private-iptv', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('pl:' + i); g.onsuccess = () => r(!!g.result); }; }), id), false);
  }]
];
