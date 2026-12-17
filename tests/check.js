'use strict';
// Static checks, no browser needed:  node tests/check.js   (npm run check)
//  1. dist/iptv.html and the root iptv.html are exactly what `node build.js` produces from src/ (nobody edited them by hand)
//  2. the page's scripts parse
//  3. no `??` or `?.` in src/js (older WebViews used by some hosts do not understand them)
//  4. every $('#id') used by the code exists in the HTML, and no id is used twice in the HTML
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const { compose } = require(path.join(root, 'build.js'));
let bad = 0;
const fail = m => { bad++; console.log('  FAIL  ' + m); };
const ok = m => console.log('  ok    ' + m);

const html = compose();
for (const f of ['dist/iptv.html', 'iptv.html']) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) fail(f + ' is missing (run: node build.js)');
  else if (fs.readFileSync(p, 'utf8') !== html) fail(f + ' differs from a fresh build of src/ (run: node build.js, and commit the result)');
  else ok(f + ' matches a fresh build');
}

const scripts = [...html.matchAll(/<script>\n([\s\S]*?)<\/script>/g)].map(m => m[1]);
let parsed = true;
scripts.forEach((s, i) => { try { new vm.Script(s, { filename: 'script' + i }); } catch (e) { parsed = false; fail('script ' + i + ' does not parse: ' + e.message); } });
if (parsed) ok(scripts.length + ' inline scripts parse');

const jsFiles = []; (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') && jsFiles.push(p); } })(path.join(root, 'src', 'js'));
let modern = 0;
for (const f of jsFiles) {
  // drop comments and the contents of strings/regex-free quotes crudely, then look for the operators
  const code = fs.readFileSync(f, 'utf8').split('\n').map(l => l.replace(/\/\/.*$/, '').replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''")).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  code.split('\n').forEach((l, i) => { if (/\?\?|\?\.[A-Za-z_$[(]/.test(l)) { modern++; fail(path.relative(root, f) + ':' + (i + 1) + ' uses ?? or ?. -> ' + l.trim().slice(0, 80)); } });
}
if (!modern) ok('no ?? or ?. in src/js');

const markup = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style>[\s\S]*?<\/style>/g, '');
const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
if (dup.length) fail('duplicate ids in the HTML: ' + [...new Set(dup)].join(', ')); else ok(ids.length + ' ids in the HTML, all unique');
const used = new Set(); for (const f of jsFiles) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\$\('#([A-Za-z][\w-]*)'\)/g)) used.add(m[1]);
const missing = [...used].filter(x => !ids.includes(x));
if (missing.length) fail("ids used in JS but not in the HTML: " + missing.join(', ')); else ok(used.size + " ids used with $('#...') all exist");

console.log(bad ? '\n' + bad + ' check(s) failed' : '\nall checks passed');
process.exit(bad ? 1 : 0);
