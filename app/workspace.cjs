'use strict';
const fs = require('node:fs');
const path = require('node:path');
const fields = [...require('./workspace.js').keys,'creation','skin'];
const pick = data => Object.fromEntries(fields.filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]]));

// Keep two generations. A failed write never replaces the last good one.
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const stamp = st => st.size + ':' + st.mtimeMs;
function create(dir) {
  const slot = n => path.join(dir,'workspace-' + (n % 2) + '.json');
  const marker = path.join(dir,'workspace-paused');
  function read(n) {
    try {
      const doc = JSON.parse(fs.readFileSync(slot(n),'utf8'));
      const s = doc.state;
      if (doc.version===1 && Number.isSafeInteger(doc.rev) && doc.rev>0 && Array.isArray(doc.files)
        && doc.files.every(f=>typeof f?.file==='string' && /\.dem$/i.test(f.file) && typeof f.stamp==='string')
        && object(s) && object(s.settings) && Array.isArray(s.picked) && Array.isArray(s.clips)
        && s.clips.every(c=>Number.isSafeInteger(c?.start) && Number.isSafeInteger(c.end) && c.end>c.start))
        return doc;
    } catch {}
  }
  let latest = [read(0),read(1)].filter(Boolean).sort((a,b)=>b.rev-a.rev)[0];
  let active = false;
  function pause() {
    if (latest) fs.writeFileSync(marker,String(latest.rev));
  }
  function ready(rev) {
    if (!latest || rev!==latest.rev) return;
    fs.rmSync(marker,{force:true});
    active = true;
  }
  function close() { if (active) pause(); }
  function save(input, stamps, settings) {
    const files = input.files.map(file => {
      if (!stamps.has(file)) throw Error('Unknown demo');
      return { file, stamp:stamps.get(file) };
    });
    const state = pick(input);
    // Keep unsaved settings only. Respect newer installation paths and preferences.
    state.settings = Object.fromEntries(Object.keys(settings)
      .filter(k=>Object.hasOwn(input.settings,k) && JSON.stringify(input.settings[k])!==JSON.stringify(settings[k]))
      .map(k=>[k,input.settings[k]]));
    const rev = (latest?.rev || 0)+1;
    const doc = { version:1, rev, files, state };
    const dest = slot(rev);
    fs.writeFileSync(dest+'.tmp',JSON.stringify(doc),'utf8');
    fs.renameSync(dest+'.tmp',dest);
    latest = doc;
    active = true;
  }
  async function open(parse, settings, manual=false) {
    const doc = latest;
    if (!doc) return {};
    if (!manual) {
      try {
        if (fs.readFileSync(marker,'utf8')===String(doc.rev))
          return { available:!!(doc.files.length || Object.keys(doc.state.settings).length) };
      } catch {}
    }
    // A second crash while opening the same project must not cause a startup loop.
    pause();
    active = false;
    const demos = [], missing = [];
    for (const {file,stamp:expected} of doc.files) {
      try {
        if (stamp(fs.statSync(file))!==expected) throw Error('Demo changed');
        const demo = await parse(file);
        if (stamp(fs.statSync(file))!==expected) throw Error('Demo changed');
        demos.push(demo);
      } catch { missing.push(path.basename(file)); }
    }
    const state = { ...pick(doc.state), demos, settings:{ ...settings, ...doc.state.settings } };
    if (!doc.files.length) return {rev:doc.rev,missing,state:{settings:state.settings,page:state.page}};
    const selected = demos.find(d=>d.path===state.selected);
    if (!selected || !selected.players.some(p=>p.id===state.player)) {
      // Never apply saved ticks or unfinished edits to another match.
      return { rev:doc.rev, missing, state:{ demos, settings:state.settings,
        selected:demos[0]?.path || '', player:demos[0]?.players[0]?.id || '', page:'demo',tab:'players',
        clips:[], picked:[] } };
    }
    if (!Number.isInteger(state.editClip) || state.editClip < -1 ||
        state.editClip >= state.clips.length || !object(state.clipDraft)) {
      state.editClip=null;
      state.clipDraft=null;
      if (state.skinEditor==='fragment') state.skinEditor=null;
    }
    return { rev:doc.rev, missing, state };
  }
  return {save,open,ready,close};
}
module.exports = { create, stamp };
