// [src/js/app] 40-state-helpers-search.js: state variables, helpers, search matcher, sound state. Part of ONE closure (joined by build.js), see README.md.
  // ---------- State ----------
  const st = { playlist: 'idle', epg: 'idle' };                      // drives the status chip
  const info = { playlist: '', epg: '', preview: '', full: '', err: '', note: '', pgeo: '', tries: [] }; // current details, shown in the Log (no history)
  let allCh = [];  // every entry of the playlist; `channels` is this list with duplicates merged (when the setting is on)
  let channels = [], sorted = [], view = [], group = '', query = '', limit = 200, epgMatched = 0, loadToken = 0;
  let starred = new Set();        // starred group names of the active playlist (shown at the top of the groups list)
  let sel = null, selBtn = null, rowBtns = new Map(), nowEls = [];
  let groupBtns = new Map();
  let lastFocus = null, sid = null, active = null, cur = -1, playbackOff = false;
  // Sound: ONE setting for every stream (preview, fullscreen, hls.js, native). autoMuted = the browser refused to start the sound
  // (autoplay rule) so the stream was started muted; the next click/key press switches the sound on again.
  let soundOn = (await kv.get('sound')) !== '0', autoMuted = false, nPaused = false;
  let pTimer = null, pTry = 0;    // preview start delay and retry counter
  let pSid = null, pMeta = null, pLast = '', placeRaf = 0; // native preview session, its video size, last zoom sent
  const VLC_UA = 'VLC/3.0.20 LibVLC/3.0.20';
  const FREE_URL = 'https://iptv-org.github.io/iptv/index.country.m3u'; // free public list from IPTV.ORG
  let playlistEpg = '';           // url-tvg from the playlist header
  let epg = new Map();            // xmltv channel id -> [{start,end,title,desc}]
  let epgNames = new Map();       // normalized name -> xmltv channel id
  let epgIds = new Map();         // lowercase xmltv id -> xmltv channel id
  let epgToken = 0, epgWorker = null, scope = 'now';
  let editId = null, delArmed = false, viewName = 'browse';
  const NOGROUP = '\u0001', FAV = '\u2665';
  const app = $('#app'), vBrowse = $('#vBrowse'), setup = $('#setup'), vSettings = $('#vSettings'), edit = $('#edit'), vLog = $('#vLog');
  const player = $('#player'), video = $('#video'), pv = $('#pv');

  // ---------- Small helpers ----------
  const fmt = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  /* Channel-name key used to match playlist channels to guide channels (must be identical in both copies):
     lower-case; keep "(2)"-style numbers; drop other (...) and [...] tags; drop a leading country tag such as
     "PT:", "PT |", "UK - "; drop quality words (hd, fhd, uhd, sd, 4k, hevc, 720p...); keep only letters and digits. */
  const norm = s => (s || '').toLowerCase().replace(/\((\d+)\)/g, ' $1 ').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/^\s*(?:pt|es|fr|uk|gb|us|de|it|br|nl|be|ch|at|pl|ro|tr|ru|ar|mx|ca|au|in|pk|ae|sa|eg|ma|dz|tn|ie|se|no|dk|fi|gr|cz|sk|hu|bg|rs|hr|si|ua|il|ir|iq|jp|kr|cn|hk|tw|th|vn|id|my|ph|sg|za|ng|ke|ao|mz|cv|pe|cl|co|ve|uy|py|bo|ec|cu|do|pr|latam|ww)\s*(?::|\||-|\u2013)\s*/, '').replace(/\b(hd|fhd|uhd|sd|4k|hevc|\d{3,4}p)\b/g, '').replace(/[^a-z0-9]/g, '');
  const secs = ms => (ms / 1000).toFixed(1) + 's';
  const ago = ms => ms < 90e3 ? 'just now' : ms < 3600e3 ? Math.round(ms / 60000) + ' min' : (ms / 3600e3).toFixed(1) + ' h';
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h; };
  const hostOf = u => { try { return new URL(u).host; } catch (e) { return ''; } };
  function explain(e) {
    if (e && e.code === 'permission_denied') return 'Web access for this site is blocked. Allow it in the address bar.';
    if (e && e.hint) return 'This needs an mHub-compatible app.';
    return (e && e.message) || String(e);
  }
  function headersFor(c) {
    const h = { ...c.headers };
    if (cfg.referer && !h.Referer) h.Referer = cfg.referer;
    if (cfg.ua && !h['User-Agent']) h['User-Agent'] = cfg.ua;
    return h;
  }
  function buildSorted() { sorted = channels.slice().sort((a, b) => collator.compare(a.name, b.name) || a.num - b.num); }
  function updateSortBtn() { $('#sort').innerHTML = sortMode === 'az' ? 'Sort: A&ndash;Z' : 'Sort: Playlist'; }
  const canNative = () => !!(hosted && mhub.capabilities && mhub.capabilities.includes('video') && mhub.video);
  const nativePrev = () => pNativeNow;
  // Sends one command to the host's native video session (op e.g. 'zoom', 'pause').
  // Returns false and records the reason in the Log if the host rejects it.
  function vsend(s, op, args) {
    try { mhub.video.send(s, op, args); return true; }
    catch (e) { info.err = 'video.send ' + op + ': ' + ((e && e.message) || e); refreshLog(); return false; }
  }

  // ---------- Search: fuzzy by default, raw regex between /slashes/ ----------
  // Lower-case and remove accents.
  const fold = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // Builds a tester for the search box text. The tester takes text that is already folded.
  //   plain text  -> its letters and digits, with any punctuation or spaces allowed between them
  //                  ("sport tv 1" -> s[^L N]*p[^L N]*o ... so it finds "sport.tv 1" and "sporttv1")
  //   /pattern/   -> used as a regular expression as written (case-insensitive)
  function makeMatcher(raw) {
    const t = (raw || '').trim();
    if (!t) return null;
    if (t.length > 2 && t[0] === '/' && t[t.length - 1] === '/') {
      try { const re = new RegExp(t.slice(1, -1), 'iu'); return s => re.test(s); } catch (e) { /* invalid regex: fall through to the fuzzy search */ }
    }
    const chars = [...fold(t).replace(/[^\p{L}\p{N}]/gu, '')];
    if (!chars.length) { const q = fold(t); return s => s.includes(q); }
    const re = new RegExp(chars.join('[^\\p{L}\\p{N}]*'), 'u');
    return s => re.test(s);
  }

