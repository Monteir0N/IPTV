'use strict';
// Builds dist/iptv.html (ONE self-contained file) from src/.
//   <!--@script a.js b.js dir/*.js-->  becomes  <script> ...the files, in this order... </script>
//   <!--@style x.css-->                becomes  <style> ... </style>
// Files named with a * are taken in alphabetical order. The result is plain HTML + JS + CSS: upload dist/iptv.html.
const fs = require('fs');
const path = require('path');
const SRC = path.join(__dirname, 'src');

function expand(pattern) {
  if (!pattern.includes('*')) return [pattern];
  const dir = path.dirname(pattern), re = new RegExp('^' + path.basename(pattern).replace(/\./g, '\\.').replace(/\*/g, '.*') + '$');
  return fs.readdirSync(path.join(SRC, dir)).filter(f => re.test(f)).sort().map(f => path.join(dir, f));
}
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');
const join = list => list.flatMap(expand).map(read).join('');

function compose() { // the finished page as a string
  let html = read('index.html');
  html = html.replace(/<!--@script ([^>]*?)-->\n/g, (_, list) => '<script>\n' + join(list.trim().split(/\s+/)) + '</script>\n');
  html = html.replace(/<!--@style ([^>]*?)-->\n/g, (_, list) => '<style>\n' + join(list.trim().split(/\s+/)) + '</style>\n');
  return html;
}

function build() {
  const html = compose();
  fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
  const out = path.join(__dirname, 'dist', 'iptv.html');
  fs.writeFileSync(out, html);
  fs.writeFileSync(path.join(__dirname, 'iptv.html'), html); // same file in the repository root, for direct hosting
  return out;
}

if (require.main === module) {
  const out = build();
  const v = /const VERSION = '([^']+)'/.exec(fs.readFileSync(out, 'utf8'));
  console.log('built ' + path.relative(process.cwd(), out) + '  (' + fs.statSync(out).size + ' bytes, version ' + (v ? v[1].split(' ')[0] : '?') + ')');
}
module.exports = { build, compose, join, expand, SRC };
