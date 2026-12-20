// [src/js/app] 90-engine-preview.js: playback engine (hls.js) and preview. Part of ONE closure (joined by build.js), see README.md.
  // ---------- Playback engine (hls.js through the host's stream proxy) ----------
  // onNoPicture(): hls.js plays sound but cannot show the picture (usually a video codec such as HEVC the browser cannot decode).
  function createEngine(el, onError, onPlaying, onNoPicture) {
    let hls = null, stream = null, token = 0, route = '', segInfo = ''; // segInfo: size/type/first bytes of the last segment the bridge returned (for the Log)
    let blobUrl = null, noPicTimer = 0, noPicSent = false; // blobUrl: synthetic one-segment playlist for a direct .ts stream
    const rescues = { media: 0, network: 0 }; // recoveries tried since the stream last played
    const kick = () => {
      el.muted = !soundOn; el.volume = 1; // every new stream starts with the chosen sound state (a mute from an earlier stream never sticks)
      const p = el.play();
      if (p && p.catch) p.catch(() => { autoMuted = soundOn; el.muted = true; const q = el.play(); if (q && q.catch) q.catch(() => {}); refreshLog(); });
    };
    function close() {
      token++;
      clearTimeout(noPicTimer); noPicSent = false; rescues.media = rescues.network = 0;
      if (hls) { hls.destroy(); hls = null; }
      if (blobUrl) { try { URL.revokeObjectURL(blobUrl); } catch (e) {} blobUrl = null; }
      try { el.pause(); } catch (e) {}
      el.removeAttribute('src'); try { el.load(); } catch (e) {}
      if (stream && hosted) { try { mhub.closeStream(stream.url); } catch (e) {} }
      stream = null;
    }
    // Route "bridge" (last resort; it corrupts binary data when the server labels it text/html): hls.js loads the playlist and every segment with mhub.fetch (native side, no CORS,
    // headers such as User-Agent/Referer allowed) instead of the host stream proxy. Used by the preview's
    // retry when the proxy route is refused (HTTP 403) although the native player can play the stream.
    function bridgeLoader(headers) {
      return class {
        constructor() { this.stats = { aborted: false, loaded: 0, retry: 0, total: 0, chunkCount: 0, bwEstimate: 0,
          loading: { start: 0, first: 0, end: 0 }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 } }; this.dead = false; }
        load(ctx, conf, cb) {
          const st = this.stats; st.loading.start = performance.now();
          mhub.fetch(ctx.url, { headers }).then(async r => {
            if (this.dead) return;
            if (!r.ok) { cb.onError({ code: r.status, text: 'HTTP ' + r.status }, ctx, r, st); return; }
            const data = ctx.responseType === 'arraybuffer' ? await r.arrayBuffer() : await r.text();
            if (this.dead) return;
            if (ctx.responseType === 'arraybuffer') {
              const u8 = new Uint8Array(data, 0, Math.min(8, data.byteLength));
              segInfo = data.byteLength + ' bytes, ' + (r.headers.get('content-type') || 'no type') + ', starts ' + Array.from(u8).map(b => b.toString(16).padStart(2, '0')).join(' ') + ' (MPEG-TS starts 47)';
            }
            st.loading.first = st.loading.end = performance.now();
            st.loaded = st.total = data.byteLength || data.length || 0;
            cb.onSuccess({ url: r.url || ctx.url, data }, st, ctx, r);
          }).catch(e => { if (!this.dead) cb.onError({ code: 0, text: String((e && e.message) || e) }, ctx, null, st); });
        }
        abort() { this.dead = true; this.stats.aborted = true; }
        destroy() { this.dead = true; }
        getCacheAge() { return null; }
      };
    }
    // Route "hybrid": playlists (manifests) come through mhub.fetch (native side, accepted by this provider with
    // the VLC user-agent), while the video segments are fetched as bytes through the host stream proxy
    // (binary-safe, unlike the bridge). Needs the proxy's `base` form so every URL can be rewritten.
    function hybridLoader(headers) {
      const Bridge = bridgeLoader(headers), Def = Hls.DefaultConfig.loader;
      return class {
        constructor(config) { this.b = new Bridge(config); this.d = new Def(config); this.cur = null; }
        get stats() { return (this.cur || this.d).stats; }
        load(ctx, conf, cb) {
          this.cur = (ctx.type === 'manifest' || ctx.type === 'level' || ctx.type === 'audioTrack' || ctx.type === 'subtitleTrack') ? this.b : this.d;
          this.cur.load(ctx, conf, cb);
        }
        abort() { this.b.abort(); this.d.abort(); }
        destroy() { this.b.destroy(); this.d.destroy(); }
        getCacheAge() { return null; }
      };
    }
    // A fatal hls.js error is first tried to repair on the spot (like the hls.js docs advise): media errors twice (the second time
    // also swapping the audio codec), network errors once. Refusals (HTTP 4xx) and playlist errors are not retried: the next route is quicker.
    function rescue(d) {
      const kind = d.type === 'mediaError' ? 'media' : d.type === 'networkError' ? 'network' : '';
      if (!kind || !hls) return false;
      if (kind === 'network' && (/^(manifest|level)Load/.test(d.details || '') || (d.response && d.response.code >= 400 && d.response.code < 500))) return false;
      if (rescues[kind] >= (kind === 'media' ? 2 : 1)) return false;
      const n = ++rescues[kind];
      if (kind === 'network') { if (typeof hls.startLoad !== 'function') return false; hls.startLoad(el.currentTime || -1); }
      else {
        if (typeof hls.recoverMediaError !== 'function') return false;
        if (n === 2 && typeof hls.swapAudioCodec === 'function') hls.swapAudioCodec();
        hls.recoverMediaError();
      }
      info.note = 'hls.js repaired a ' + kind + ' error (' + (d.details || '?') + ') without restarting, attempt ' + n;
      refreshLog();
      return true;
    }
    function noPicture(my, why) {
      if (noPicSent || my !== token || !onNoPicture) return;
      noPicSent = true; onNoPicture(why);
    }
    // Direct MPEG-TS streams (.../123.ts) are no playlist: hls.js gets a made-up one-segment playlist that points at the stream.
    const isTs = u => /\.ts(\?|$)/i.test(String(u).split('#')[0]) && !/\.m3u8?(\?|$)/i.test(u);
    function attach(s, c, my, headers) {
      route = s.bridge ? 'bridge (mhub.fetch)' : s.hybrid ? 'hybrid (playlist via mhub.fetch, segments via host proxy)' : (s.proxied ? 'host proxy' : 'direct') + (s.base ? ', base form' : s.proxied ? ', path form' : '');
      const isFile = /\.(mp4|mkv|webm|mp3|aac|ogg)(\?|$)/i.test(c.url);
      if (window.Hls && Hls.isSupported() && !isFile) {
        const conf = { enableWorker: true, startFragPrefetch: true, // (same settings another host-app uses with IPTV providers)
          manifestLoadPolicy: { default: { maxTimeToFirstByteMs: 30000, maxLoadTimeMs: 35000, timeoutRetry: null, errorRetry: { maxNumRetry: 1, retryDelayMs: 300, maxRetryDelayMs: 300 } } } };
        const ts = isTs(c.url) && !s.bridge; // (the bridge cannot carry an endless stream)
        if (s.bridge) conf.loader = bridgeLoader(headers);
        else if (s.hybrid && !ts) conf.loader = hybridLoader(headers);
        // Proxied stream: send every request (also root-relative and cross-host ones) through the host proxy.
        if (s.base) conf.xhrSetup = (xhr, url) => {
          if (!url.startsWith(s.base) && !url.startsWith('blob:')) xhr.open('GET', s.base + '?u=' + encodeURIComponent(url), true);
        };
        let src = s.base ? c.url : s.url;
        if (ts) { // the one segment is the stream itself (through the host proxy when there is one); fetched progressively
          const seg = s.base ? s.base + '?u=' + encodeURIComponent(c.url) : s.url;
          blobUrl = URL.createObjectURL(new Blob(['#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:99999\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:99999,\n' + seg + '\n#EXT-X-ENDLIST\n'], { type: 'application/x-mpegURL' }));
          src = blobUrl; conf.progressive = true; route += ', direct .ts stream';
        }
        hls = new Hls(conf);
        hls.on(Hls.Events.MANIFEST_PARSED, kick);
        const ev = Hls.Events;
        if (ev.LEVEL_LOADED) hls.on(ev.LEVEL_LOADED, (_, d) => { // live: start at the beginning of the segment nearest to the live edge (once)
          if (hls.__synced) return; hls.__synced = true;
          try {
            const det = d && d.details, pos = hls.liveSyncPosition;
            if (!det || !det.live || typeof pos !== 'number') return;
            const fr = det.fragments || [], i = fr.findIndex(f => pos >= f.start && pos < f.start + f.duration);
            if (i < 0) return;
            const k = pos - fr[i].start > fr[i].duration / 2 && i + 2 < fr.length ? i + 1 : i, at = fr[k].start;
            if (Math.abs(at - pos) >= 0.25 && !blobUrl) { hls.stopLoad(); hls.startLoad(at + 0.01); }
          } catch (e) {}
        });
        // Sound without picture: audio is buffered but the video track never is (codec the browser cannot decode).
        let tr = null;
        if (ev.BUFFER_APPENDED) hls.on(ev.BUFFER_APPENDED, (_, d) => { tr = d && d.timeRanges; });
        if (ev.FRAG_BUFFERED) hls.on(ev.FRAG_BUFFERED, (_, d) => {
          if (!d || !d.frag || d.frag.type !== 'main' || !tr || !tr.video || tr.video.length || !tr.audio || !tr.audio.length) return;
          noPicture(my, 'audio only: the video track is not decodable by hls.js');
        });
        hls.on(Hls.Events.ERROR, (_, d) => {
          if (!d.fatal || my !== token) return;
          if (rescue(d)) return;
          let host = ''; try { host = new URL((d.frag && d.frag.url) || d.url, location.href).host; } catch (e) {}
          onError(new Error(d.details + (d.response ? ' HTTP ' + d.response.code : '') + (host ? ' @' + host : '') + (d.reason ? ' [' + d.reason + ']' : '') + (s.bridge && segInfo ? ' [last segment: ' + segInfo + ']' : '')));
        });
        hls.loadSource(src);
        hls.attachMedia(el);
      } else { el.src = s.url; kick(); }
    }
    async function open(c, headers, mode) { // mode: undefined (host proxy) | 'hybrid' | 'bridge'
      close();
      const my = token;
      try {
        const s = mode === 'bridge' && hosted && mhub.fetch ? { url: c.url, bridge: true } : hosted
          ? await mhub.openStream({ url: c.url, headers: Object.keys(headers).length ? headers : undefined, cors: true })
          : { url: c.url };
        if (my !== token) { if (hosted) { try { mhub.closeStream(s.url); } catch (e) {} } return; }
        if (mode === 'hybrid' && s.base && mhub.fetch) s.hybrid = true;
        stream = s;
        attach(s, c, my, headers);
      } catch (e) { if (my === token) onError(e); }
    }
    el.onplaying = () => {
      rescues.media = rescues.network = 0;
      if (hls && onNoPicture) { // slower check: still no picture size a few seconds after playing started
        const my = token; clearTimeout(noPicTimer);
        noPicTimer = setTimeout(() => { if (hls && my === token && !el.paused && el.readyState >= 2 && !el.videoWidth) noPicture(my, 'audio only: no picture after 4 s'); }, 4000);
      }
      if (onPlaying) onPlaying();
    };
    el.onerror = () => { if (el.getAttribute('src')) onError(new Error('Media error')); };
    return { open, close, route: () => route };
  }

  // ---------- Preview (small player on the right) ----------
  // Two engines: the host's native player (its picture is placed into the preview box) or hls.js.
  const setPMsg = t => { $('#pmsg').textContent = t || ''; };
  // Headers for the preview; the retry (second try) adds a VLC user-agent when none is configured.
  function previewHeaders(c, retry) {
    const h = headersFor(c);
    if (retry && !h['User-Agent']) h['User-Agent'] = VLC_UA;
    return h;
  }
  function pStopNative() {
    if (pSid) { try { mhub.video.close(pSid); } catch (e) {} }
    pSid = null; pMeta = null; pLast = '';
    document.documentElement.classList.remove('nprev');
  }
  let pOn = false; // true while a preview connection may still be open at the provider
  let pPlaying = false; // the preview of the selected channel is playing (so fullscreen can reuse it)
  let adopted = '';     // '' | 'native' | 'hls': fullscreen is currently showing the preview's own connection
  function pClose() { pPlaying = false; pEng.close(); pStopNative(); }
  // Effective mode (native needs the host's video capability).
  const useNative = () => playerMode === 'native' && canNative();
  // Player for one channel: the playlist's chosen player, unless an automatic switch is in progress (c._engSw) or an earlier
  // switch worked for this channel (engMem, only while automatic switching is on).
  function engineFor(c) {
    let m = c && c._engSw; if (!m && autoEng && c) m = engMem.get(favKey(c));
    if (m === 'native') return canNative() ? 'native' : 'hls';
    if (m === 'hls') return 'hls';
    return useNative() ? 'native' : 'hls';
  }
  // Errors that mean "this player cannot decode it" (not a refusal or a network problem): worth trying the other player.
  const codecError = msg => !/HTTP|40\d|50\d|network|timeout|timed out|refused|reset|abort|Failed to fetch/i.test(msg || '');
  // Routes to try, in order. Native mode = just native. hls mode = the route that last worked for THIS channel,
  // then the one that last worked for the playlist, then the default order.
  function routeOrder(c) {
    if (engineFor(c) === 'native') return ['native'];
    const o = HLS_ORDER.filter(r => ROUTES[r].ok());
    for (const r of [playlistRoute, c && routeMem.get(favKey(c))]) // (channel memory ends up first)
      if (r && o.includes(r)) { o.splice(o.indexOf(r), 1); o.unshift(r); }
    return o;
  }
  function updatePlayerBtn() {
    const b = $('#rPlayer'); if (!b) return;
    b.querySelector('span').textContent = useNative() ? 'Player: Native' : 'Player: HLS' + (playlistRoute ? ' (' + playlistRoute + ')' : '');
    b.disabled = !canNative();
  }
  // One preview attempt with the n-th route of pOrder. Every attempt sends the VLC user-agent unless the playlist
  // sets its own. hls.js routes can scale the picture into the box; the native route cannot (picture stays large).
  function pOpen(c, n) {
    pOn = true;
    pv.muted = !soundOn; nPaused = false;
    pClose();
    pRoute = pOrder[Math.min(n, pOrder.length - 1)];
    // Native gets exactly the headers fullscreen uses (no forced VLC user-agent: some providers refuse it);
    // hls.js routes send the VLC user-agent unless the playlist sets its own.
    const h = !ROUTES[pRoute].hls ? headersFor(c) : previewHeaders(c, true);
    if (!ROUTES[pRoute].hls) {
      pNativeNow = true; pMode = undefined;
      pSid = 'p' + Date.now(); pMeta = null; pLast = '';
      mhub.video.open({ sid: pSid, url: c.url, headers: h, isLive: true, title: c.name, poster: c.logo || undefined, muted: !soundOn, volume: 1 });
      placeNative(true);
    } else {
      pNativeNow = false; pMode = ROUTES[pRoute].mode;
      pEng.open(c, h, pMode);
    }
  }
  // Moves the host's picture (a surface behind the page) into the preview box: scale it down, then shift it.
  // Maths: the picture fills the screen when unzoomed (pw x ph, keeping aspect ratio).
  // s = scale so it fits the box; x,y = offset of the box centre from the screen centre.
  // `pLast` remembers the last values sent so identical zooms are not repeated.
  function placeNative(force) {
    if (!pSid || vBrowse.hidden || !player.hidden) return;
    const r = $('#pbox').getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    const W = innerWidth, H = innerHeight;
    const a = pMeta && pMeta.width && pMeta.height ? pMeta.width / pMeta.height : 16 / 9;
    const pw = a > W / H ? W : H * a, ph = a > W / H ? W / a : H;   // size of the picture when not zoomed
    const s = Math.min(r.width / pw, r.height / ph);
    const x = r.left + r.width / 2 - W / 2, y = r.top + r.height / 2 - H / 2;
    const key = s.toFixed(4) + ',' + Math.round(x) + ',' + Math.round(y);
    if (!force && key === pLast) return;
    pLast = key;
    vsend(pSid, 'zoom', { s, x, y });
    info.pgeo = 'zoom sent: scale ' + s.toFixed(3) + ', offset ' + Math.round(x) + ',' + Math.round(y) + ' px \u00b7 box ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' at ' + Math.round(r.left) + ',' + Math.round(r.top) + ' \u00b7 video ' + (pMeta && pMeta.width ? pMeta.width + 'x' + pMeta.height : 'size unknown (assuming 16:9)');
    refreshLog();
  }
  // Coalesces many layout events (resize, scroll, load) into one placement per animation frame.
  function schedPlace(force) {
    if (!pSid || placeRaf) return;
    placeRaf = requestAnimationFrame(() => { placeRaf = 0; placeNative(force); });
  }
  // Codec/format problem with automatic switching on: try the other player once. Returns true when a switch was started.
  function switchEngine(c, msg) {
    if (!(autoEng && !c._engSw && codecError(msg) && (pNativeNow || canNative()))) return false;
    const was = pNativeNow ? 'native' : 'hls';
    c._engSw = was === 'native' ? 'hls' : 'native';
    info.err = 'Preview: ' + msg + ' - switching player to ' + c._engSw;
    info.preview = c.name + ' \u00b7 switching to ' + (c._engSw === 'native' ? 'native' : 'hls.js') + ' player';
    setPMsg('Trying the other player\u2026');
    pTry = 0; pOrder = routeOrder(c); pClose(); clearTimeout(pTimer);
    pTimer = setTimeout(() => { if (sel === c && player.hidden && !vBrowse.hidden) pOpen(c, 0); }, ZAP_WAIT);
    refreshLog(); return true;
  }
  // hls.js plays the sound but cannot show a picture: with automatic switching on that is a reason to try the native player at once
  // (no other hls.js route would help). With it off nothing changes: it may be a radio channel.
  function previewNoPicture(why) {
    const c = sel; if (!c) return;
    info.note = c.name + ': ' + why;
    if (adopted) { if (autoEng && canNative() && !(active && active.triedNative)) { c._engSw = 'native'; reopenFull(c); } refreshLog(); return; }
    if (!switchEngine(c, 'No picture: ' + why)) refreshLog();
  }
  function previewError(e) {
    const c = sel; if (!c) return;
    if (adopted) { if (fullNext(c, explain(e))) return; setMsg('Playback failed: ' + explain(e)); info.err = 'Fullscreen (shared): ' + explain(e); markRow(c); refreshLog(); return; }
    const msg = explain(e);
    info.tries.push(pRoute + (pNativeNow ? '' : ' [' + (pEng.route() || '?') + ']') + ': ' + msg.slice(0, 90));
    if (pTry < pOrder.length - 1) { // next route in pOrder (see pOpen); the 1 s wait lets the provider release the old connection
      pTry++;
      info.err = 'Preview (retrying): ' + msg;
      info.preview = c.name + ' \u00b7 retrying (' + pOrder[pTry] + ')';
      setPMsg('Retrying\u2026');
      pClose(); clearTimeout(pTimer); // (pOn stays true: the provider may still hold the old connection)
      pTimer = setTimeout(() => { if (sel === c && player.hidden && !vBrowse.hidden) pOpen(c, pTry); }, 1000);
      refreshLog(); return;
    }
    if (switchEngine(c, msg)) return;
    if (nextSource(c)) { // every route failed for this source: count it and try the next duplicate source
      markRow(c);
      info.err = 'Preview: source failed (' + msg + '), trying backup ' + (c.si + 1) + '/' + c.srcs.length;
      info.preview = c.name + ' \u00b7 trying backup source ' + (c.si + 1) + '/' + c.srcs.length;
      setPMsg('Source failed, trying backup ' + (c.si + 1) + '/' + c.srcs.length + '\u2026');
      c._engSw = null; pTry = 0; pOrder = routeOrder(c); pClose(); clearTimeout(pTimer);
      pTimer = setTimeout(() => { if (sel === c && player.hidden && !vBrowse.hidden) pOpen(c, 0); }, 1000);
      refreshLog(); return;
    }
    c._engSw = null;
    markRow(c);
    info.err = 'Preview: ' + msg;
    info.preview = c.name + ' \u00b7 error: ' + msg;
    setPMsg('Preview failed: ' + msg + (/403/.test(msg) ? ' (403: provider refused. User-agent block or connection limit?)' : '') + ' \u2014 press the channel again for fullscreen.');
    refreshLog();
  }
  function previewPlaying() {
    setPMsg(''); pPlaying = true;
    if (sel) {
      winMap.set(sel.url, { route: pRoute });
      markOk(sel.url); sel._tried = null;
      if (sel.si && !sel._manual) { sel.srcs.unshift(sel.srcs.splice(sel.si, 1)[0]); sel.si = 0; } // the backup that worked becomes the first source (not after a manual pick)
      markRow(sel);
    }
    if (sel && autoEng) { // remember a player that only works after a switch (and forget it when the chosen player works again)
      const k = favKey(sel), m = pNativeNow ? 'native' : 'hls', base = useNative() ? 'native' : 'hls';
      if (m !== base ? engMem.get(k) !== m : engMem.has(k)) { if (m !== base) { engMem.delete(k); engMem.set(k, m); } else engMem.delete(k); saveEng(); }
    }
    if (ROUTES[pRoute].hls && sel) { // remember the hls.js route that worked: for this channel and as the playlist's default
      if (routeMem.get(favKey(sel)) !== pRoute) { routeMem.delete(favKey(sel)); routeMem.set(favKey(sel), pRoute); saveRoutes(); }
      if (pRoute !== playlistRoute && activeId) { playlistRoute = pRoute; kv.set('route:' + activeId, pRoute); updatePlayerBtn(); }
    }
    info.preview = (sel ? sel.name : '') + ' \u00b7 playing' + (nativePrev() ? ' (native)' : '') + (pTry ? ' (after ' + pTry + ' failed attempt' + (pTry > 1 ? 's' : '') + ')' : '') + ' [' + pRoute + ']';
    refreshLog();
  }
  const pEng = createEngine(pv, previewError, previewPlaying, previewNoPicture);
  function onNativePreview(d) { // events of the native preview session
    if (d.ev === 'meta') { pMeta = { width: d.width, height: d.height }; schedPlace(true); }
    else if (d.ev === 'frame') {
      document.documentElement.classList.add('nprev'); schedPlace(true); previewPlaying();
      // A new host session starts unzoomed and may apply its own layout just after the first
      // picture, so send the zoom again a little later (cheap, and harmless if already right).
      for (const ms of [250, 800, 2000]) setTimeout(() => { if (pSid === d.sid) { pLast = ''; placeNative(true); } }, ms);
    }
    else if (d.ev === 'playing') { nPaused = false; vsend(d.sid, 'muted', { m: !soundOn }); previewPlaying(); }
    else if (d.ev === 'pause') nPaused = true;
    else if (d.ev === 'waiting') setPMsg('Loading\u2026');
    else if (d.ev === 'error') previewError(new Error(d.message || 'native player error'));
  }
  function updatePreviewInfo() {
    const c = sel;
    $('#pph').hidden = !!c;
    $('#pinfo').hidden = !c;
    if (!c) return;
    const im = $('#pLogo');
    im.hidden = !c.logo; if (c.logo) { im.referrerPolicy = 'no-referrer'; im.src = c.logo; } else im.removeAttribute('src');
    im.onerror = () => { im.hidden = true; };
    $('#pName').textContent = c.name; $('#pGrp').textContent = c.group; $('#pNum').textContent = '\u2116 ' + (c.dn || c.num);
  }
  // Closes the old connection right away, then starts the new one after a short delay
  // (providers often allow a single connection and release the old one a moment later).
  function startPreview(c, delay) {
    clearTimeout(pTimer);
    pTry = 0; info.tries = []; pOrder = routeOrder(c);
    pClose();
    setPMsg('Loading\u2026');
    info.preview = c.name + ' (' + hostOf(c.url) + ') \u00b7 loading';
    pTimer = setTimeout(() => {
      if (sel !== c || !player.hidden || vBrowse.hidden) return;
      pOpen(c, false);
    }, delay == null ? 1000 : delay);
    refreshLog();
  }
  function select(c, noPreview) {
    if (selBtn) selBtn.classList.remove('sel');
    sel = c; selBtn = rowBtns.get(c) || null;
    if (selBtn) selBtn.classList.add('sel');
    updatePreviewInfo(); updatePsrc(); renderEpgPanel();
    if (!noPreview) startPreview(c);
  }
  $('#pbox').ondblclick = () => { if (sel) openFull(sel); };   // double click the preview = fullscreen
  player.ondblclick = e => { if (e.target.closest && e.target.closest('#fbar')) return; closePlayer(); }; // double click the fullscreen picture = back to the preview
  // keep the native picture glued to the preview box when the layout changes
  if (window.ResizeObserver) new ResizeObserver(() => schedPlace()).observe($('#pbox'));
  addEventListener('resize', () => schedPlace());
  addEventListener('scroll', () => schedPlace(), true);

