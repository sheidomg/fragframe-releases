'use strict';
// Файлы настроек и очереди: запись целиком через временный файл, чтобы сбой питания не оставил половину JSON.
const fs = require('node:fs'),
  path = require('node:path');
function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  try {
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  } catch {
    // Антивирус может держать файл открытым: пишем напрямую.
    fs.rmSync(tmp, { force: true });
    fs.writeFileSync(file, text);
  }
}
// Значение чужого типа в settings.json ломало бы каждую проверку перед записью: берём стандартное.
function repair(settings, defaults) {
  const out = { ...settings };
  for (const [k, d] of Object.entries(defaults)) {
    const v = out[k];
    if (typeof v !== typeof d || v === null || Array.isArray(v) !== Array.isArray(d) || (typeof v === 'number' && !Number.isFinite(v)))
      out[k] = d;
  }
  return out;
}
module.exports = { writeAtomic, repair };
