'use strict';
// Tiny test runner. Usage:  node run.js [--grep text]      (IPTV_FILE=/path/to/iptv.html to test another file)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const host = require('./lib/host');

const grep = (() => { const i = process.argv.indexOf('--grep'); return i > 0 ? process.argv[i + 1].toLowerCase() : ''; })();

(async () => {
  console.log('Testing ' + host.FILE + '\n');
  if (!fs.existsSync(host.FILE)) { console.error('iptv.html not found. Set IPTV_FILE=/path/to/iptv.html'); process.exit(2); }
  const browser = await chromium.launch();
  const files = fs.readdirSync(path.join(__dirname, 'cases')).filter(f => f.endsWith('.test.js')).sort();
  let pass = 0, fail = 0;
  for (const f of files) {
    console.log(f.replace('.test.js', ''));
    for (const [name, fn] of require('./cases/' + f)) {
      if (grep && !(f + ' ' + name).toLowerCase().includes(grep)) continue;
      const opened = [];
      const t = {
        open: async o => { const h = await host.open(browser, o); opened.push(h); return h; },
        ok: (c, msg) => { if (!c) throw new Error(msg || 'expected a truthy value'); },
        eq: (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || 'values differ') + '\n      got:      ' + JSON.stringify(a) + '\n      expected: ' + JSON.stringify(b)); },
        has: (s, sub, msg) => { if (!String(s).includes(sub)) throw new Error((msg || 'text does not contain ' + JSON.stringify(sub)) + '\n      in: ' + String(s).slice(0, 300)); }
      };
      const t0 = Date.now();
      try {
        await Promise.race([fn(t), new Promise((_, rj) => setTimeout(() => rj(new Error('timed out after 25 s')), 25000))]);
        for (const h of opened) if (h.errors.length && !h.allowErrors) throw new Error('page errors: ' + h.errors.join(' | '));
        console.log('  PASS  ' + name + '  (' + (Date.now() - t0) + ' ms)'); pass++;
      } catch (e) {
        console.log('  FAIL  ' + name + '\n      ' + e.message); fail++;
      }
      for (const h of opened) await h.close().catch(() => {});
    }
  }
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
