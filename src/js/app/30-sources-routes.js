// [src/js/app] 30-sources-routes.js: sources, routes, duplicates, failing links. Part of ONE closure (joined by build.js), see README.md.
  // ---- Dead links and duplicate sources ----
  // deadMap: stream url -> { n: failures in a row, t: last failure }. A failure is counted only when EVERY route
  // failed for that source; a success clears it. A source with n >= DEAD_AFTER is "failing": the channel is dimmed
  // (or hidden, setting "Hide failing channels"), and duplicates are tried in order with failing ones last.
  // Persisted per playlist (kv key dead:<playlistId>); because the key is the URL, marks disappear when links change.
  const DEAD_AFTER = 2;
  let deadMap = new Map(), deadTimer = null;
  const deadN = u => { const d = deadMap.get(u); return d ? d.n : 0; };
  const srcList = c => c.srcs || [{ url: c.url }];
  const isDead = c => srcList(c).every(x => deadN(x.url) >= DEAD_AFTER);   // every source of the channel is failing
  function saveDead() {
    clearTimeout(deadTimer);
    deadTimer = setTimeout(() => {
      while (deadMap.size > 5000) deadMap.delete(deadMap.keys().next().value);
      if (activeId) kv.set('dead:' + activeId, JSON.stringify(Object.fromEntries(deadMap)));
    }, 500);
  }
  function markFail(url) { const d = deadMap.get(url) || { n: 0, t: 0 }; d.n++; d.t = Date.now(); deadMap.delete(url); deadMap.set(url, d); saveDead(); }
  function markOk(url) { if (deadMap.delete(url)) saveDead(); }
  // Duplicates: entries with the same stable key AND the same cleaned name are one channel with several sources
  // (c.srcs = [{url, headers}], c.si = the source in use). The name check stops a wrongly shared tvg-id from
  // merging different channels. Playlist order is kept, failing sources go last.
  let srcPref = new Map();  // merge key -> stream url the user picked (kv sp:<playlistId>); that source goes first
  const saveSrcPref = () => { while (srcPref.size > 3000) srcPref.delete(srcPref.keys().next().value); if (activeId) kv.set('sp:' + activeId, JSON.stringify(Object.fromEntries(srcPref))); };
  let mergeDup = (await kv.get('merge')) !== '0';     // default on
  let noLink = (await kv.get('nolink')) === '1';   // the host refused file access once: playlist files are copied, not linked
  let autoEng = (await kv.get('autoeng')) === '1';  // automatic player switch on codec/format errors (default off)
  let hideDead = (await kv.get('hidedead')) === '1';  // default off
  function applySource(c, i) { c.si = i; c.url = c.srcs[i].url; c.headers = c.srcs[i].headers; }
  function mergeChannels(list) {
    const by = new Map(), out = [];
    for (const c of list) {
      c.srcs = [{ url: c.url0, headers: c.headers0 }]; c.si = 0; c.url = c.url0; c.headers = c.headers0; c._tried = null;
      const k = favKey(c) + '#' + norm(c.name), p = by.get(k);
      if (!p) { c._mk = k; by.set(k, c); out.push(c); }
      else if (!p.srcs.some(x => x.url === c.url0)) p.srcs.push({ url: c.url0, headers: c.headers0 });
    }
    for (const c of out) if (c.srcs.length > 1) {
      c.srcs = c.srcs.filter(x => deadN(x.url) < DEAD_AFTER).concat(c.srcs.filter(x => deadN(x.url) >= DEAD_AFTER));
      const pu = srcPref.get(c._mk), i = pu ? c.srcs.findIndex(x => x.url === pu) : -1; // the source the user chose comes first
      if (i > 0) c.srcs.unshift(c.srcs.splice(i, 1)[0]);
      applySource(c, 0);
    }
    return out;
  }
  // After the last route failed for the source in use: count the failure and switch to the next untried source.
  function nextSource(c) {
    markFail(c.url);
    if (!c.srcs || c.srcs.length < 2) return false;
    c._tried = c._tried || new Set(); c._tried.add(c.si);
    const n = c.srcs.findIndex((x, i) => !c._tried.has(i));
    if (n < 0) { c._tried = null; return false; }
    applySource(c, n); return true;
  }
  // Manual source choice (preview arrows / fullscreen bar). The pick is remembered per channel (sp:<playlistId>).
  function cycleSource(c, d) {
    const n = c.srcs ? c.srcs.length : 0; if (n < 2) return false;
    applySource(c, (c.si + d + n) % n);
    c._manual = true; c._tried = null; c._exh = false;
    srcPref.set(c._mk, c.url); saveSrcPref();
    markRow(c); return true;
  }
  // "This source shows the wrong channel": count it as failing for good (so it sorts last from now on) and forget it as a pick.
  function markWrong(c) {
    deadMap.delete(c.url); deadMap.set(c.url, { n: DEAD_AFTER, t: Date.now() }); saveDead();
    if (srcPref.get(c._mk) === c.url) { srcPref.delete(c._mk); saveSrcPref(); }
    markRow(c);
  }
  // Preview: the small "Source 2/3" row under the picture
  function updatePsrc() {
    const c = sel, box = $('#psrc'); if (!box) return;
    box.hidden = !(c && c.srcs && c.srcs.length > 1);
    if (box.hidden) return;
    $('#psTxt').textContent = 'Source ' + (c.si + 1) + '/' + c.srcs.length + ' \u00b7 ' + hostOf(c.url) + (deadN(c.url) >= DEAD_AFTER ? ' \u00b7 \u26a0 failing' : '');
  }
  // Small markers shown under the channel name: number of sources, backup in use, failing.
  function chTags(c) {
    const t = [];
    if (c.srcs && c.srcs.length > 1) t.push('\u00d7' + c.srcs.length + (c.si ? ' \u00b7 backup ' + (c.si + 1) : ''));
    if (isDead(c)) t.push('\u26a0 failing');
    return t.join(' \u00b7 ');
  }
  function markRow(c) { // refresh the dimming and markers of one visible row
    if (c === sel) updatePsrc();
    const b = rowBtns.get(c); if (!b) return;
    b.parentElement.classList.toggle('dead', isDead(c));
    let x = b.querySelector('.tagx'); const tx = chTags(c);
    if (!x && tx) { x = mk('span', 'tagx'); b.querySelector('.txt').append(x); }
    if (x) { x.textContent = tx; x.hidden = !tx; }
  }
  const hid = c => hideDead && isDead(c);
  const winMap = new Map();   // stream url -> { route } that played in the preview (fullscreen reuses it)
  let playerMode = 'native', playlistRoute = '';
  let pOrder = ['native'], pRoute = 'native';
  let pNativeNow = false, pMode;  // engine used by the current preview attempt
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

