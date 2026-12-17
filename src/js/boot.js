/* Startup diagnostics. Plain old JavaScript on purpose, so it runs even where the main script cannot. */
(function () {
  var b = window.__boot = { ok: false, errs: [] };
  function show(extra) {
    var el = document.getElementById('boot');
    if (!el) return;
    if (b.ok && !b.errs.length) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    el.textContent = (b.ok ? 'Error' : 'Failed to start') + '\n' + (b.errs.join('\n') || extra || '') + '\n\n' + navigator.userAgent;
  }
  b.err = function (m) { b.errs.push(String(m)); show(); };
  b.up = function () {
    b.ok = true;
    var s = document.getElementById('starting'); if (s) s.style.display = 'none';
    show();
  };
  window.addEventListener('error', function (e) { b.err((e.message || 'error') + (e.lineno ? ' (line ' + e.lineno + ')' : '')); });
  window.addEventListener('unhandledrejection', function (e) { var r = e.reason; b.err('Promise: ' + ((r && r.message) || r)); });
  setTimeout(function () { if (!b.ok) show('Still starting after 8 s. The page script may not have run (blocked script or very old browser).'); }, 8000);
})();
