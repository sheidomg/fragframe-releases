'use strict';
// Длинные клипы: HLAE передаёт кадры сразу в FFmpeg, на диск попадает сжатое видео, а не TGA (16 ГБ на минуту в 1440x1080).
const fs = require('node:fs'),
  path = require('node:path');
const materials = require('./materials.cjs');
// Слои материалов, глубины и оружия читаются отдельными кадрами, поэтому с ними остаётся обычный захват.
const active = (o) => o.stream === true && !materials.enabled(o) && !o.recordDepth && !o.recordViewmodel;
const NAME = { nvenc: 'FragFrameStream', cpu: 'FragFrameStreamCpu' };
// Промежуточный файл почти без потерь и с полным цветом: итоговое качество задаёт обычное кодирование после записи.
const VIDEO = {
  nvenc: '-c:v h264_nvenc -preset p4 -tune hq -rc constqp -qp 10',
  cpu: '-c:v libx264 -preset ultrafast -qp 10',
};
const engine = (o) => (o.streamEngine === 'cpu' || o.encoder !== 'nvenc' ? 'cpu' : 'nvenc');
// Консоль CS2 обрезает строку на 255 символах: команда должна быть короче, цвет помечает сам фильтр scale.
function commands(o) {
  const e = engine(o),
    name = NAME[e];
  return {
    name,
    create:
      `mirv_streams settings add ffmpeg ${name} "-vf scale=out_color_matrix=bt709:out_range=tv,format=yuv444p,setsar=1 ` +
      `${VIDEO[e]} -y {QUOTE}{AFX_OUTPUT_FILE}{QUOTE}"`,
    target: `mirv_streams settings edit ${name} path "{STREAM_PATH}\\video.mkv"`,
  };
}
// 0,4 байта на пиксель: с запасом для динамичной картинки
function estimate(o, c) {
  const [w, h] = o.resolution.split('x').map(Number);
  return w * h * 0.4 * Math.ceil(((c.end - c.start) * o.fps) / 64);
}
// Хук ищет FFmpeg в <HLAE>\ffmpeg. Рабочую настройку пользователя не меняем.
function link(hlaeExe, ffmpeg) {
  const dir = path.join(path.dirname(hlaeExe), 'ffmpeg'),
    ini = path.join(dir, 'ffmpeg.ini');
  if (ffmpeg.length > 259) throw Error('Слишком длинный путь к FFmpeg');
  const read = () => {
    try {
      const b = fs.readFileSync(ini);
      return b[0] === 0xff && b[1] === 0xfe ? b.toString('utf16le') : b.toString('latin1');
    } catch {
      return '';
    }
  };
  const old = (read().match(/^\s*Path\s*=\s*(.+?)\s*$/im) || [])[1];
  if (old ? fs.existsSync(old) : fs.existsSync(path.join(dir, 'bin', 'ffmpeg.exe'))) return old || path.join(dir, 'bin', 'ffmpeg.exe');
  fs.mkdirSync(dir, { recursive: true });
  // UTF-16 с BOM: иначе Windows прочитает кириллицу в пути неправильно
  fs.writeFileSync(ini, Buffer.from('\ufeff[Ffmpeg]\r\nPath=' + ffmpeg + '\r\n', 'utf16le'));
  return ffmpeg;
}
module.exports = { active, commands, estimate, link, engine };
