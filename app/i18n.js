'use strict';
// Перевод интерфейса. Тексты в коде остаются русскими; переводится только то, что попадает на экран
// (строки внутри элементов и подсказки), поэтому данные, настройки и журнал на диске не меняются.
((root) => {
  const node = typeof module === 'object' && module.exports;
  const EN = node ? require('./i18n-en.js') : root.FF_EN;
  const CYR = /[а-яё]/i;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exact = new Map(), patterns = [];
  for (const [ru, en] of Object.entries(EN)) {
    if (!ru.includes('{}')) {
      exact.set(ru, en);
      if (/^[·—] /.test(ru) && ru[0] === en[0]) exact.set(ru.slice(2), en.slice(2));
      continue;
    }
    const lit = ru.split('{}');
    // У коротких единиц («{} с», «{} МБ») рядом может стоять только число, иначе заденем имена
    const short = lit.join('').replace(/[^а-яё]/gi, '').length < 4;
    let re = '^';
    lit.forEach((part, i) => {
      re += esc(part);
      if (i === lit.length - 1) return;
      const unit = short && /^\s?[а-яё]/i.test(lit[i + 1]);
      re += unit ? '([\\d.,:/–\\-]+)' : i === lit.length - 2 && !lit[i + 1] ? '([^]*)' : '([^]*?)';
    });
    patterns.push({ re: new RegExp(re + '$'), out: en.split('{}'), weight: lit.join('').length });
  }
  patterns.sort((a, b) => b.weight - a.weight);
  const SPLIT = ['\n', '  ', '; ', ' · ', ' — ', ', ', ': '];
  const cache = new Map();
  function en(text, depth = 0) {
    if (!CYR.test(text)) return text;
    const known = cache.get(text);
    if (known !== undefined) return known;
    const body = text.trim(), lead = text.slice(0, text.indexOf(body)), tail = text.slice(lead.length + body.length);
    const res = lead + translate(body, depth) + tail;
    if (cache.size > 5000) cache.clear();
    cache.set(text, res);
    return res;
  }
  function translate(s, depth) {
    if (exact.has(s)) return exact.get(s);
    if (depth > 6) return s;
    if (s.includes('\n')) return s.split('\n').map((x) => en(x, depth + 1)).join('\n');
    for (const { re, out } of patterns) {
      const m = re.exec(s);
      if (m) return out.map((part, i) => part + (i < out.length - 1 ? en(m[i + 1], depth + 1) : '')).join('');
    }
    for (const sep of SPLIT) if (s.includes(sep)) return s.split(sep).map((x) => en(x, depth + 1)).join(sep);
    return s;
  }
  // Русский — для тех, у кого Windows на русском, украинском, белорусском или казахском
  const byLocale = (loc) => (/^(ru|uk|be|kk)\b/i.test(String(loc || '')) ? 'ru' : 'en');
  if (node) { module.exports = { en, byLocale, t: (lang, s) => (lang === 'en' ? en(String(s)) : s), EN }; return; }

  let lang = root.ff?.language === 'en' ? 'en' : 'ru';
  const t = (s) => (lang === 'en' && typeof s === 'string' ? en(s) : s);
  const set = (next) => { lang = next === 'en' ? 'en' : 'ru'; document.documentElement.lang = lang; };
  const ATTR = ['title', 'placeholder', 'aria-label', 'alt', 'label'];
  const React = root.React, create = React.createElement;
  const child = (c) => (typeof c === 'string' ? t(c) : Array.isArray(c) ? c.map(child) : c);
  React.createElement = function (type, props, ...children) {
    // Только настоящие элементы страницы: компонентам данные уходят без изменений
    if (lang === 'en' && (typeof type === 'string' || type === React.Fragment)) {
      if (props) for (const k of ATTR) if (typeof props[k] === 'string' && CYR.test(props[k])) props = { ...props, [k]: t(props[k]) };
      children = children.map(child);
    }
    return create(type, props, ...children);
  };
  const ask = root.confirm.bind(root);
  root.confirm = (s) => ask(t(String(s)));
  set(lang);
  root.FFI18n = { t, set, get lang() { return lang; }, get locale() { return lang === 'en' ? 'en-GB' : 'ru-RU'; } };
})(globalThis);
