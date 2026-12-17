// [src/js/app] 20-playlists-favorites.js: playlists and favorites. Part of ONE closure (joined by build.js), see README.md.
  // ---------- Playlists (several, each with its own EPG) ----------
  let lists = parse(await kv.get('lists'), null);
  if (!Array.isArray(lists)) { // carry over the single playlist from older versions
    const old = parse(await kv.get('cfg'), {});
    lists = old.url ? [{ id: 'p1', name: 'My playlist', url: old.url, epg: old.epg || '', referer: old.referer || '', ua: old.ua || '' }] : [];
    await kv.set('lists', JSON.stringify(lists));
  }
  let activeId = (await kv.get('active')) || '';
  if (!lists.some(p => p.id === activeId)) activeId = lists[0] ? lists[0].id : '';
  let cfg = lists.find(p => p.id === activeId) || {}; // the active playlist
  const saveLists = () => kv.set('lists', JSON.stringify(lists));
  const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  // Favorites survive changing stream links: a channel is identified by a STABLE key (favKey), not by its URL.
  // `favs` holds stable keys; entries that still look like URLs (saved by older versions) are converted to keys
  // the first time a playlist containing that URL is loaded (migrateFavs).
  const favs = new Set(parse(await kv.get('favs'), []));
  // Stable key: the playlist's tvg-id when there is one ("id:sporttv1.pt"), otherwise group + cleaned name
  // ("nm:portugal|sporttv1"). Channels sharing a tvg-id (several qualities/sources) share a favorite.
  const favKey = c => c.fk || (c.fk = c.tvgId ? 'id:' + c.tvgId.toLowerCase() : 'nm:' + norm(c.group) + '|' + norm(c.name));
  const isFav = c => favs.has(favKey(c)) || favs.has(c.url);
  function toggleFav(c) {
    if (isFav(c)) { favs.delete(favKey(c)); favs.delete(c.url); } else favs.add(favKey(c));
    kv.set('favs', JSON.stringify([...favs]));
  }
  function migrateFavs() { // old URL-based favorites -> stable keys (only for channels present in this playlist)
    let changed = false;
    for (const c of allCh) for (const u of [c.url0 || c.url]) if (favs.has(u)) { favs.delete(u); favs.add(favKey(c)); changed = true; }
    if (changed) kv.set('favs', JSON.stringify([...favs]));
  }
  let sortMode = (await kv.get('sort')) === 'pl' ? 'pl' : 'az'; // 'az' = alphabetical, 'pl' = playlist order
  // Preview engine is automatic per channel (see pOpen / previewError): hls.js first, host native player as fallback.
  // winMap remembers, per stream URL, which engine/route actually played in the preview, so fullscreen can reuse it.
  // Player choice is manual (rail button "Player") and remembered per playlist:
  //   playerMode  'native' = host's native player | 'hls' = hls.js          (kv key pmode:<playlistId>)
  //   playlistRoute  which hls.js method worked: 'proxy' (all through the host proxy) or
  //                  'hybrid' (playlist via mhub.fetch, segments via proxy)   (kv key route:<playlistId>)
  // Native mode makes ONE attempt (some providers refuse rapid reconnects); hls mode tries its methods in order.
  // Route table: every way to play a stream, in one place.
  //   hls   true = hls.js (can scale into the preview box), false = host native player
  //   mode  argument for pEng/fEng.open: undefined = everything through the host stream proxy,
  //         'hybrid' = playlists via mhub.fetch + segments via the proxy
  //   ok()  whether this route can be used on this host
  // 'bridge' (everything via mhub.fetch) is deliberately NOT listed: it corrupts segments some providers serve as text/html.
  const ROUTES = {
    native: { hls: false, mode: undefined, ok: () => canNative() },
    proxy:  { hls: true,  mode: undefined, ok: () => true },
    hybrid: { hls: true,  mode: 'hybrid',  ok: () => !!(hosted && mhub.fetch && mhub.openStream) }
  };
  const HLS_ORDER = ['proxy', 'hybrid']; // default order of the hls.js routes
  // Remembered hls.js route per channel (key = favKey), persisted per playlist (kv key rt:<playlistId>).
  let routeMem = new Map();
  let engMem = new Map(); // channel key -> 'native' | 'hls': the player that worked after an automatic switch (kv eng:<playlist>)
  const saveEng = () => { if (activeId) kv.set('eng:' + activeId, JSON.stringify(Object.fromEntries([...engMem].slice(-3000)))); };
  const saveRoutes = () => { // keep the newest 3000 entries
    while (routeMem.size > 3000) routeMem.delete(routeMem.keys().next().value);
    if (activeId) kv.set('rt:' + activeId, JSON.stringify(Object.fromEntries(routeMem)));
  };
