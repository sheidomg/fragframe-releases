'use strict';
// Где установлен Steam: реестр (Steam часто стоит не в Program Files), затем стандартная папка.
const fs = require('node:fs'),
  path = require('node:path'),
  { execFileSync } = require('node:child_process');
const standard = () => path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam');
const KEYS = [
  ['HKCU\\Software\\Valve\\Steam', 'SteamPath'],
  ['HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'],
  ['HKLM\\SOFTWARE\\Valve\\Steam', 'InstallPath'],
];
const query = (key, name) =>
  execFileSync('reg.exe', ['query', key, '/v', name], { windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
// reg.exe пишет в кодировке консоли: для русских путей это cp866, а не UTF-8.
function parseReg(out, exists = fs.existsSync) {
  for (const enc of ['utf-8', 'ibm866', 'windows-1251']) {
    const m = /REG_SZ\s+(.+?)\s*$/m.exec(new TextDecoder(enc).decode(out));
    if (m && exists(m[1])) return path.normalize(m[1]);
  }
  return '';
}
let cached = '';
function root({ reg = query, exists = fs.existsSync, fresh = false } = {}) {
  if (cached && !fresh) return cached;
  let found = '';
  for (const [key, name] of KEYS) {
    try {
      found = parseReg(reg(key, name), exists);
    } catch {}
    if (found) break;
  }
  if (fresh) return found || standard();
  if (found) cached = found;
  return found || standard();
}
// Все библиотеки Steam: сама папка Steam и диски из libraryfolders.vdf.
function libraries(steam = root()) {
  const out = [steam];
  for (const f of ['steamapps', 'config'])
    try {
      const text = fs.readFileSync(path.join(steam, f, 'libraryfolders.vdf'), 'utf8');
      for (const m of text.matchAll(/"path"\s*"([^"]+)"/g)) out.push(path.normalize(m[1].replace(/\\\\/g, '\\')));
    } catch {}
  const seen = new Set();
  return out.filter((p) => !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()));
}
module.exports = { root, libraries, parseReg };
