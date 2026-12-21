// [src/js/app] 70-playlist-manager-backup.js: playlist manager, settings, backup. Part of ONE closure (joined by build.js), see README.md.
  // ---------- M3U parsing ----------
  // Turns M3U text into the `channels` array. Reads #EXTM3U (url-tvg = the playlist's own EPG),
  // #EXTINF attributes (tvg-id, tvg-name, tvg-logo, group-title), #EXTVLCOPT lines (referrer, user-agent headers),
  // and resolves relative stream URLs against `base`. Fills `channels`; per-group numbers (c.dn)
  // are assigned later in render().
  function parseM3U(text, base) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    playlistEpg = '';
    const head = lines.find(l => l.startsWith('#EXTM3U'));
    if (head) {
      const a = {};
      for (const m of head.matchAll(/([\w-]+)="([^"]*)"/g)) a[m[1].toLowerCase()] = m[2];
      playlistEpg = epgUrlList(a['url-tvg'] || a['x-tvg-url'] || '').join(','); // every guide address of the header, not just the first
    }
    // No channel list: the URL itself is one HLS stream.
    if (!lines.some(l => l.startsWith('#EXTINF')))
      return [{ name: 'Live stream', group: '', logo: '', url: base, headers: {}, tvgId: '' }];
    const out = []; let c = null;
    for (const l of lines) {
      if (l.startsWith('#EXTINF')) {
        const a = {};
        for (const m of l.matchAll(/([\w-]+)="([^"]*)"/g)) a[m[1].toLowerCase()] = m[2];
        const q = l.lastIndexOf('",');
        const name = (q >= 0 ? l.slice(q + 2) : l.slice(l.indexOf(',') + 1)).trim();
        c = {
          name: name || a['tvg-name'] || 'Channel', group: a['group-title'] || '',
          logo: a['tvg-logo'] || '', tvgId: a['tvg-id'] || '', tvgName: a['tvg-name'] || '', headers: {}
        };
      } else if (c && l.startsWith('#EXTVLCOPT:')) {
        const i = l.indexOf('='); const k = l.slice(11, i), v = l.slice(i + 1);
        if (/refer/i.test(k)) c.headers.Referer = v;
        else if (/user-agent/i.test(k)) c.headers['User-Agent'] = v;
      } else if (!l.startsWith('#') && c) {
        try { c.url = new URL(l, base).href; out.push(c); } catch (e) {}
        c = null;
      }
    }
    return out;
  }

  // ---------- Playlist manager (Settings) ----------
  function renderLists() {
    const box = $('#plist'); box.textContent = '';
    if (!lists.length) { box.append(mk('p', 'mut', 'No playlists yet.')); return; }
    for (const p of lists) {
      const row = mk('div', 'row');
      const b = mk('button', 'ch');
      const t = mk('div', 'txt');
      t.append(mk('span', 'nm', (p.id === activeId ? '\u25cf ' : '') + p.name),
               mk('span', 'now', (p.local ? (p.local === 'file' ? 'Local file: ' : 'Local copy: ') + (p.fname || '') : hostOf(p.url)) + (p.epg ? ' \u00b7 EPG' : '')));
      b.append(t);
      b.onclick = () => { if (p.id === activeId && channels.length) screen('browse'); else openList(p.id); };
      const ed = mk('button', 'star', 'Edit');
      ed.onclick = () => showEdit(p.id);
      row.append(b, ed); box.append(row);
    }
  }
  function showManager() {
    renderLists();
    screen('setup');
    const first = $('#plist .ch'); (first || $('#addPl')).focus();
  }
  // Local playlist picked in the edit form: { kind: 'file' (link to the file, desktop) | 'copy' (text kept in this app), handle, text, label }.
  // keep:true = the saved one is unchanged. null = none.
  let eLoc = null;
  const canPick = () => typeof window.showOpenFilePicker === 'function';
  function showLocal() {
    $('#eLocalInfo').textContent = eLoc ? 'Local playlist: ' + eLoc.label + (eLoc.kind === 'file' ? ' (a link to the file: Reload reads it again)' : ' (a copy kept in this app: choose the file again to update it)') + (noLink ? ' This host does not allow linked files.' : '') : '';
    $('#eLocalClear').hidden = !eLoc;
    $('#eFile').textContent = eLoc ? 'Choose another file\u2026' : 'Choose a file\u2026';
  }
  $('#eFile').onclick = async () => {
    if (canPick() && !noLink) {
      try {
        const [h] = await window.showOpenFilePicker({ multiple: false, types: [{ description: 'Playlist', accept: { 'text/plain': ['.m3u', '.m3u8', '.txt'] } }] });
        eLoc = { kind: 'file', handle: h, label: h.name };
        try { eLoc.text = await (await h.getFile()).text(); } catch (e) {} // a copy as well: used when the host later refuses access to the file
        $('#eErr').textContent = ''; showLocal(); return;
      } catch (e) { if (e && e.name === 'AbortError') return; /* no picker after all: use the ordinary file box */ }
    }
    $('#eFilePick').click();
  };
  $('#eFilePick').onchange = async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 60e6) { $('#eErr').textContent = 'That file is too large to be a playlist.'; return; }
    eLoc = { kind: 'copy', text: await f.text(), label: f.name }; $('#eErr').textContent = ''; showLocal();
  };
  $('#eLocalClear').onclick = () => { eLoc = null; showLocal(); };
  async function saveLocalData(id, loc) { // keeps the chosen playlist for the list `id`; false if the browser refused to store it
    if (loc.kind === 'file') {
      const ok = await idbSet('fh:' + id, loc.handle);
      if (typeof loc.text === 'string' && loc.text) await idbSet('pl:' + id, loc.text); else idbDel('pl:' + id);
      return ok;
    }
    const ok = await idbSet('pl:' + id, loc.text); idbDel('fh:' + id); return ok;
  }
  function showEdit(id) {
    editId = id; delArmed = false;
    const p = id ? lists.find(x => x.id === id) : null;
    eLoc = p && p.local ? { keep: true, kind: p.local, label: p.fname || '' } : null; $('#eText').value = ''; showLocal();
    $('#eTitle').textContent = p ? 'Edit playlist' : 'Add playlist';
    $('#eName').value = p ? p.name : ''; $('#eUrl').value = p ? p.url : '';
    $('#eEpg').value = p ? (p.epg || '') : ''; $('#eRef').value = p ? (p.referer || '') : ''; $('#eUa').value = p ? (p.ua || '') : '';
    $('#eErr').textContent = '';
    $('#eDel').hidden = !p; $('#eDel').textContent = 'Delete playlist';
    $('#eCancel').hidden = !lists.length;
    screen('edit');
    $('#eName').focus();
  }
  function openList(id) { // make a playlist the active one and load it
    activeId = id; kv.set('active', id);
    cfg = lists.find(p => p.id === id) || {};
    load();
  }
  $('#addPl').onclick = () => showEdit(null);
  // One tap adds the free public IPTV.ORG list (grouped by country). If it is already in the list, it is just opened.
  // ---- Channel options ----
  function showSettings() {
    $('#epgRefresh').hidden = !lists.length;
    $('#autoEngBtn').onclick = () => { autoEng = !autoEng; kv.set('autoeng', autoEng ? '1' : '0'); updateToggles(); refreshLog(); };
  updateToggles();
    screen('settings');
    $('#mergeBtn').focus();
  }
  function updateToggles() {
    $('#autoEngBtn').textContent = 'Automatic player switch on codec errors: ' + (autoEng ? 'On' : 'Off');
    $('#mergeBtn').textContent = 'Merge duplicate channels: ' + (mergeDup ? 'On' : 'Off');
    $('#hideDeadBtn').textContent = 'Hide failing channels: ' + (hideDead ? 'On' : 'Off');
  }
  function rebuildChannels() { // after merge / hide settings change: rebuild the lists without reloading the playlist
    allCh.forEach(c => { c.url = c.url0; c.headers = c.headers0; c.srcs = null; c.si = 0; });
    channels = mergeDup ? mergeChannels(allCh) : allCh;
    if (!mergeDup) allCh.forEach(c => { c.srcs = null; });
    if (sel && !channels.includes(sel)) { sel = null; pClose(); setPMsg(''); renderEpgPanel(); }
    buildSorted(); limit = 200;
    info.playlist = channels.length + ' channels loaded' + (channels.length < allCh.length ? ' (' + (allCh.length - channels.length) + ' duplicate sources merged)' : '');
    buildGroups(); render(); renderTop();
    if (epg.size) loadEpg(); // guide data is matched per channel object (uses the saved guide, no new download)
  }
  $('#mergeBtn').onclick = () => { mergeDup = !mergeDup; kv.set('merge', mergeDup ? '1' : '0'); updateToggles(); rebuildChannels(); };
  $('#hideDeadBtn').onclick = () => { hideDead = !hideDead; kv.set('hidedead', hideDead ? '1' : '0'); updateToggles(); limit = 200; buildGroups(); render(); };
  $('#clearDead').onclick = () => { deadMap.clear(); saveDead(); channels.forEach(c => { c._tried = null; }); buildGroups(); render(); $('#clearDead').textContent = 'Cleared'; setTimeout(() => { $('#clearDead').textContent = 'Clear failure marks'; }, 2000); };
  updateToggles();

  // ---- Backup / restore (settings only; the guide cache is downloaded again) ----
  const BK_KEY = /^(lists|active|favs|sort|merge|hidedead|autoeng|(?:sg|pmode|route|rt|sp|eng):[A-Za-z0-9_-]{1,64})$/; // keys an import may write
  const bkMsg = t => { $('#bkMsg').textContent = t; };
  async function bkCollect() {
    const keys = ['lists', 'active', 'favs', 'sort', 'merge', 'hidedead', 'autoeng'];
    for (const l of lists) for (const pre of ['sg', 'pmode', 'route', 'rt', 'sp', 'eng']) keys.push(pre + ':' + l.id);
    const data = {};
    for (const k of keys) { const v = await kv.get(k); if (typeof v === 'string' && v) data[k] = v; }
    return { app: 'my-web-iptv-player', format: 1, version: VERSION.split(' ')[0], exported: new Date().toISOString(), data };
  }
  $('#bkExport').onclick = async () => {
    const obj = await bkCollect(), txt = JSON.stringify(obj, null, 1);
    const box = $('#bkText'); box.hidden = false; box.value = txt; $('#bkApply').hidden = true;
    let copied = false;
    try { await navigator.clipboard.writeText(txt); copied = true; } catch (e) {}
    try { // offer a file as well (some hosts ignore downloads: the text in the box can be saved instead)
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
      a.download = 'iptv-settings.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) {}
    bkMsg('Exported ' + Object.keys(obj.data).length + ' items' + (copied ? ', copied to the clipboard' : '') + '. A file iptv-settings.json was offered for download; if nothing downloaded, copy the text below. It contains your playlist URLs: keep it private. Local playlists are listed, but their files are not included: choose them again after importing.');
  };
  $('#bkFileBtn').onclick = () => $('#bkFile').click();
  $('#bkFile').onchange = async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 5e6) { bkMsg('That file is too large to be a settings export.'); return; }
    $('#bkText').hidden = false; $('#bkText').value = await f.text(); $('#bkApply').hidden = false;
    bkMsg('File loaded. Press "Import the settings in the box" to apply it.');
  };
  $('#bkText').oninput = () => { $('#bkApply').hidden = !$('#bkText').value.trim(); };
  let bkArmed = null;
  $('#bkApply').onclick = async () => {
    let obj;
    try { obj = JSON.parse($('#bkText').value); } catch (e) { bkMsg('That is not valid settings text (JSON could not be read).'); return; }
    const d = obj && obj.app === 'my-web-iptv-player' && obj.data && typeof obj.data === 'object' ? obj.data : null;
    if (!d) { bkMsg('This does not look like an export from this player.'); return; }
    const items = Object.entries(d).filter(([k, v]) => BK_KEY.test(k) && typeof v === 'string' && v.length < 3e6);
    let okLists = false; try { okLists = Array.isArray(JSON.parse(d.lists || '[]')); } catch (e) {}
    if (!items.length || !okLists) { bkMsg('Nothing usable was found in that text.'); return; }
    if (!bkArmed) { // two presses: this replaces what is saved on this device
      bkArmed = setTimeout(() => { bkArmed = null; $('#bkApply').textContent = 'Import the settings in the box'; }, 7000);
      $('#bkApply').textContent = 'Press again to confirm (replaces your current settings)';
      return;
    }
    clearTimeout(bkArmed); bkArmed = null;
    for (const [k, v] of items) await kv.set(k, v);
    bkMsg('Imported ' + items.length + ' items. Reloading\u2026'); setTimeout(() => location.reload(), 700);
  };

  $('#addFree').onclick = async () => {
    const have = lists.find(p => p.url === FREE_URL);
    if (have) { openList(have.id); return; }
    const np = { id: newId(), name: 'IPTV-ORG (Free)', url: FREE_URL, epg: '', referer: '', ua: '' };
    lists.push(np);
    await saveLists();
    openList(np.id);
  };
  $('#eCancel').onclick = () => { if (lists.length) showManager(); };
  $('#eSave').onclick = async () => {
    const err = m => { $('#eErr').textContent = m; };
    const url = $('#eUrl').value.trim();
    const pasted = $('#eText').value.trim();
    let loc = eLoc;
    if (pasted) { // pasted text wins over a file chosen earlier
      if (!/^#EXTM3U/i.test(pasted) && !/#EXTINF/i.test(pasted)) { err('The pasted text does not look like a playlist (#EXTM3U ...).'); return; }
      loc = { kind: 'copy', text: pasted, label: 'pasted text' };
    }
    if (loc && url) { err('Use either a playlist address or a local playlist, not both. Clear one of them.'); return; }
    if (!loc && !url) { err('A playlist address (URL), a file or pasted text is required.'); return; }
    if (url) { try { new URL(url); } catch (e) { err('The playlist URL does not look valid.'); return; } }
    const epgUrl = $('#eEpg').value.trim();
    if (epgUrl) { try { new URL(epgUrl); } catch (e) { err('The EPG URL does not look valid.'); return; } }
    let name = $('#eName').value.trim();
    if (!name) name = loc ? String(loc.label || 'Local playlist').replace(/\.(m3u8?|txt)$/i, '') : (hostOf(url) || 'Playlist');
    const old = editId ? lists.find(x => x.id === editId) : null;
    const np = { id: old ? old.id : newId(), name, url, epg: epgUrl, referer: $('#eRef').value.trim(), ua: $('#eUa').value.trim() };
    let newLocal = false;
    if (loc) {
      np.local = loc.kind; np.fname = loc.label || '';
      if (!loc.keep) { // a new file or text: store it (the old one, if any, is replaced)
        if (!(await saveLocalData(np.id, loc))) { err('This browser would not store the playlist (storage full or blocked).'); return; }
        newLocal = true;
      }
    } else if (old && old.local) { idbDel('fh:' + old.id); idbDel('pl:' + old.id); } // switched back to an address
    if (old) lists[lists.indexOf(old)] = np; else lists.push(np);
    await saveLists();
    if (!old) { openList(np.id); return; }
    if (np.id === activeId) {
      const same = !newLocal && old.url === np.url && (old.local || '') === (np.local || '') && (old.epg || '') === np.epg && (old.referer || '') === np.referer && (old.ua || '') === np.ua;
      cfg = np;
      if (same) { renderTop(); showManager(); } else load();
    } else showManager();
  };
  $('#eDel').onclick = async () => {
    if (!delArmed) { delArmed = true; $('#eDel').textContent = 'Press again to confirm delete'; return; }
    const id = editId;
    lists = lists.filter(p => p.id !== id);
    await saveLists();
    idbDel('epg:' + id); idbDel('fh:' + id); idbDel('pl:' + id);
    kv.set('sg:' + id, '[]'); // forget its starred groups
    if (id === activeId) {
      if (lists.length) openList(lists[0].id);
      else { activeId = ''; kv.set('active', ''); cfg = {}; resetState(); st.playlist = 'idle'; renderTop(); showEdit(null); }
    } else showManager();
  };

