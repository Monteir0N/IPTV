// [src/js/app] 60-epg.js: EPG loading and matching. Part of ONE closure (joined by build.js), see README.md.
  // ---------- EPG ----------
  function nowOf(c, t = Date.now()) {
    const l = c.epgId && epg.get(c.epgId);
    if (!l) return null;
    for (const p of l) { if (p.start <= t && t < p.end) return p; if (p.start > t) break; }
    return null;
  }
  function nowText(c) {
    const p = (query.trim() && c._hit) || nowOf(c);
    return p ? fmt(p.start) + '\u2013' + fmt(p.end) + '  ' + p.title : '';
  }
  function updateNowEls() { for (const x of nowEls) x.el.textContent = nowText(x.c); }
  function updateScope() {
    $('#scope').hidden = !epg.size;
    $('#scope').textContent = scope === 'now' ? 'LIVE' : 'Soon';
  }
  function epgDone() { // call whenever the guide data or its state changed
    updateScope();
    updateGroupCounts();
    if (query.trim()) render(); else updateNowEls();
    renderEpgPanel();
    renderTop();
  }

  // Turns a parse result into the lookup tables and matches channels to guide entries.
  function applyEpg(r) {
    const names = new Map(), ids = new Map(), prog = new Map();
    for (const id of r.ids) { ids.set(id.toLowerCase(), id); if (norm(id)) names.set(norm(id), id); }
    for (const [n, id] of r.names) if (norm(n)) names.set(norm(n), id);
    for (const [id, a] of r.prog) prog.set(id, a.map(x => ({ start: x[0], end: x[1], title: x[2], desc: x[3] })));
    epg = prog; epgNames = names; epgIds = ids;
    let matched = 0;
    for (const c of channels) {
      let id = c.tvgId ? epgIds.get(c.tvgId.toLowerCase()) : null;
      if (!id) id = epgNames.get(norm(c.name));                              // 2) cleaned channel name
      if (!id && c.tvgName) id = epgNames.get(norm(c.tvgName));              // 3) tvg-name attribute, cleaned
      c.epgId = id && epg.has(id) ? id : null;
      if (c.epgId) matched++;
    }
    epgMatched = matched;
    return matched;
  }

  // Runs the worker with one message; resolves {noWorker:true} if workers are unavailable.
  function runWorker(msg) {
    return new Promise((resolve, reject) => {
      let w;
      try {
        const src = 'const parseXmltv=' + parseXmltv.toString() + ';(' + epgWorkerMain.toString() + ')();';
        w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      } catch (e) { resolve({ noWorker: true }); return; }
      epgWorker = w;
      w.onmessage = m => {
        w.terminate(); if (epgWorker === w) epgWorker = null;
        m.data.err ? reject(new Error(m.data.err)) : resolve(m.data);
      };
      w.onerror = () => { w.terminate(); if (epgWorker === w) epgWorker = null; resolve({ noWorker: true }); };
      w.postMessage(msg);
    });
  }

  // force=true skips the "saved guide is fresh enough" shortcut.
  async function loadEpg(force) {
    const my = ++epgToken;
    if (epgWorker) { epgWorker.terminate(); epgWorker = null; }
    const url = cfg.epg || playlistEpg;
    if (!url) { epg = new Map(); epgMatched = 0; st.epg = 'none'; info.epg = 'EPG: none configured'; epgDone(); return; }

    const pid = activeId, ck = 'epg:' + pid; // each playlist keeps its own saved guide
    const want = {
      ids: [...new Set(channels.map(c => c.tvgId.toLowerCase()).filter(Boolean))],
      names: [...new Set(channels.flatMap(c => [norm(c.name), c.tvgName ? norm(c.tvgName) : '']).filter(Boolean))]
    };
    const sig = want.ids.length + ':' + want.names.length + ':' + hash(want.ids.join('|') + '#' + want.names.join('|'));

    st.epg = 'loading'; info.epg = 'EPG: loading\u2026'; renderTop();

    // 1) Show the saved guide immediately if there is one.
    let hadCache = false;
    let cached = await idbGet(ck);
    if (!cached && pid === 'p1') cached = await idbGet('epg'); // guide saved by version 1.8 and older
    if (my !== epgToken) return;
    if (cached && cached.url === url && cached.data) {
      hadCache = true;
      const age = Date.now() - cached.at;
      const matched = applyEpg(cached.data);
      const fresh = !force && cached.sig === sig && age < 6 * 3600e3;
      st.epg = fresh ? 'ok' : 'loading';
      info.epg = 'EPG: ' + matched + ' of ' + channels.length + ' channels matched (saved ' + ago(age) + ' ago)' + (fresh ? '' : ' \u00b7 refreshing\u2026');
      epgDone();
      if (fresh) return;
    } else {
      info.epg = 'EPG: downloading\u2026'; renderTop();
    }

    // 2) Download + parse. Three routes, best first; the Log says which one worked.
    try {
      const absUrl = new URL(url, location.href).href;
      const now = Date.now(), lo = now - 2 * 3600e3, hi = now + 48 * 3600e3;
      let r, mode, tDl, tParse, size, why = [];

      // Route 1: the worker downloads straight from the EPG server (needs CORS there).
      let w = await runWorker({ url: absUrl, lo, hi, want });
      if (my !== epgToken) return;
      if (w.data) {
        r = w.data; mode = 'direct fetch in worker'; tDl = w.tFetch; tParse = w.tParse; size = w.size;
      } else {
        why.push('direct: ' + (w.netFail || (w.noWorker ? 'no worker' : 'failed')));

        // Route 2: ask the host's stream proxy for a local address of the guide; the worker
        // downloads that (no CORS problem, nothing crosses the page thread).
        if (!w.noWorker) {
          if (hosted && !playbackOff && mhub.capabilities.includes('streamProxy')) {
            let s = null;
            try { s = await mhub.openStream({ url: absUrl, cors: true }); }
            catch (e) { why.push('proxy: ' + explain(e)); }
            if (s) {
              if (s.proxied) {
                const purl = s.base ? s.base + '?u=' + encodeURIComponent(absUrl) : s.url;
                const w2 = await runWorker({ url: purl, lo, hi, want });
                try { mhub.closeStream(s.url); } catch (e) {}
                if (my !== epgToken) return;
                if (w2.data) {
                  r = w2.data; mode = 'host proxy, fetch in worker'; tDl = w2.tFetch; tParse = w2.tParse; size = w2.size;
                } else why.push('proxy: ' + (w2.netFail || 'failed'));
              } else why.push('proxy: not proxied');
            }
          } else why.push('proxy: ' + (!hosted ? 'no host' : playbackOff ? 'playback off' : 'unavailable'));
        }

        // Route 3 (slow, freezes the page while it transfers): download through the mHub
        // bridge, then parse in the worker.
        if (!r) {
          const t0 = performance.now();
          const res = await mhub.fetch(url);
          if (!res.ok) throw new Error('EPG HTTP ' + res.status);
          const buf = await res.arrayBuffer();
          tDl = performance.now() - t0; size = buf.byteLength;
          if (my !== epgToken) return;
          info.epg = 'EPG: processing\u2026'; renderTop();
          const t1 = performance.now();
          const w3 = await runWorker({ buf, lo, hi, want });
          if (my !== epgToken) return;
          if (w3.data) { r = w3.data; mode = 'bridge download, worker parse'; }
          else { r = await parseXmltv(buf, lo, hi, want, true); mode = 'bridge download, main thread parse'; }
          tParse = performance.now() - t1;
        }
      }
      if (my !== epgToken) return;

      const matched = applyEpg(r);
      st.epg = 'ok';
      info.epg = 'EPG: ' + matched + ' of ' + channels.length + ' channels matched' +
        (matched ? '' : ' (check tvg-id or channel names)') +
        ' \u00b7 ' + (size / 1048576).toFixed(1) + ' MB' +
        ' \u00b7 download ' + secs(tDl) + ', parse ' + secs(tParse) + ' (' + mode + ')' +
        (why.length ? ' [' + why.join('; ') + ']' : '');
      idbSet(ck, { url, sig, at: Date.now(), data: r }); // saved for next time
    } catch (e) {
      if (my !== epgToken) return;
      if (!hadCache) { epg = new Map(); epgMatched = 0; }
      st.epg = 'fail';
      info.epg = 'EPG ' + (hadCache ? 'refresh ' : '') + 'failed: ' + explain(e) + (hadCache ? ' (using saved guide)' : '');
      info.err = info.epg;
    }
    epgDone();
  }

  // Guide panel under the preview: what is on now and what comes next.
  function renderEpgPanel() {
    const box = $('#epgp'); box.textContent = '';
    const note = t => box.append(mk('div', 'card mut', t));
    if (!sel) { note('Select a channel to see what is on.'); return; }
    const l = sel.epgId && epg.get(sel.epgId);
    if (!l) {
      note(st.epg === 'loading' ? 'Guide is loading\u2026' : st.epg === 'none' ? 'No guide configured for this playlist.' : 'No guide data for this channel.');
      return;
    }
    const t = Date.now();
    const i = l.findIndex(p => p.end > t);
    if (i < 0) { note('No upcoming programmes in the guide.'); return; }
    const isNow = l[i].start <= t;
    const card = (tag, p, now) => {
      const d = mk('div', 'card' + (now ? ' now' : ''));
      d.append(mk('div', 'tag', tag), mk('div', 'ct', p.title || '\u2014'));
      if (p.desc) d.append(mk('div', 'cd', p.desc));
      if (now) {
        const pb = mk('div', 'pbar'), fill = mk('i');
        fill.style.width = Math.max(0, Math.min(100, (t - p.start) / (p.end - p.start) * 100)) + '%';
        pb.append(fill); d.append(pb);
      }
      d.append((() => { const r = mk('div', 'ctime'); r.append(mk('span', '', fmt(p.start)), mk('span', '', fmt(p.end))); return r; })());
      return d;
    };
    if (isNow) box.append(card('NOW', l[i], true));
    const from = isNow ? i + 1 : i;
    l.slice(from, from + 4).forEach((p, k) => box.append(card(k === 0 ? 'NEXT' : 'LATER', p, false)));
  }

