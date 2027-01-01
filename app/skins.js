'use strict';
(() => {
  const h = React.createElement;
  const { useEffect, useRef, useState } = React;
  const button = (text, onClick, attrs = {}) => h('button', { type:'button', onClick, ...attrs }, text);
  const slotFor = model => model.kind === 'gun' ? model.key : model.kind;
  const weaponKey = name => 'weapon_' + String(name).toLowerCase().replace(/^weapon_/, '').replace(/_off$/, '');
  const vanilla = model => ({ title:'Без покрытия', paint:0, min:0, max:1, image:model.image });
  const targets = (side, both, slot) => both && slot !== 'agent' ? ['t','ct'] : [side];

  function Picture({ image }) {
    const canvas = useRef(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      const node = canvas.current;
      let active = true;
      setFailed(false);
      if (!image) return;
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        window.ff.skinImage(image).then(result => {
          if (!active) return;
          if (!result) return setFailed(true);
          const { pixels, width, height } = result;
          node.width = width;
          node.height = height;
          node.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
        }).catch(() => active && setFailed(true));
      }, { rootMargin:'120px' });
      observer.observe(node);
      return () => { active = false; observer.disconnect(); };
    }, [image]);
    return h('div', { className:'skArt' },
      h('canvas', { ref:canvas, hidden:!image || failed, 'aria-hidden':true }),
      (!image || failed) && h('span', null, '+'));
  }

  function Card({ title, note, image, selected, rarity, click }) {
    return button(h(React.Fragment, null, h(Picture, { image, key:image }),
      h('strong', null, title), h('small', null, note)), click, {
      className:'skCard ' + (rarity || ''), 'aria-pressed':!!selected, title:[title,note].filter(Boolean).join(' · ')
    });
  }

  function Editor({ app, onClose, fragment }) {
    const { settings, clips, editClip } = app.state;
    const demo = app.d() || { players:[], events:[] };
    const dialog = useRef(null);
    const players = demo.players.filter(p => /^\d{17}$/.test(p.id));
    const saved = useRef(app.workspace?.draft('skin')).current;
    const initial = saved?.player || fragment && clips[editClip]?.pov || app.state.player;
    const [player, setPlayer] = useState(players.find(p => p.id === initial) || players[0]);
    const teamFor = p => {
      const clip = fragment && clips[editClip];
      const event = clip && demo.events.find(e => e.tick >= clip.start && e.tick < clip.end &&
        (e.attacker === p?.id || e.victim === p?.id));
      const team = event && (event.attacker === p.id ? event.aTeam : event.vTeam);
      return (team || p?.team) === 'CT' ? 'ct' : 't';
    };
    const [side, setSide] = useState(() => saved?.side || teamFor(player));
    const [both, setBoth] = useState(saved?.both ?? true);
    const [sets, setSets] = useState(saved?.sets || settings.skinPlayers || {});
    const [presets, setPresets] = useState(saved?.presets || settings.skinPresets || {});
    const [preset, setPreset] = useState(saved?.preset || '');
    const [naming, setNaming] = useState(saved?.naming ?? null);
    const [models, setModels] = useState([]);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [slot, setSlot] = useState(saved?.slot || '');
    const [model, setModel] = useState(null);
    const [query, setQuery] = useState(saved?.query || '');
    const [draft, setDraft] = useState(null);
    useEffect(() => {
      const node = dialog.current;
      node.showModal();
      window.ff.skinCatalog().then(items=>{
        const found=items.find(m=>m.id===saved?.model);
        if (found) {
          setModel(found);
          if (saved.draft && (saved.draft.paint===0 || found.finishes.some(k=>k.paint===saved.draft.paint)))
            setDraft(saved.draft);
        } else if (saved?.model) setSlot('');
        setModels(items);
      }).catch(e => setError(e.message));
      return () => node.close();
    }, []);
    React.useLayoutEffect(()=>{
      if (models.length) app.workspace?.edit('skin',{player:player?.id,side,both,sets,presets,
        preset,naming,slot,model:model?.id,query,draft});
    },[models,player,side,both,sets,presets,preset,naming,slot,model,query,draft]);
    const equipment = sets[player?.id] || {};
    const current = equipment[side] || {};
    const used = new Set(demo.events.filter(e => e.attacker === player?.id).map(e => weaponKey(e.weapon)));
    const guns = models.filter(m => m.kind === 'gun' && (used.has(m.key) || current[m.key]));
    const labels = { knife:'Нож', gloves:'Перчатки', agent:'Агент ' + side.toUpperCase(), gun:'Добавить оружие' };
    const reset = () => { setSlot(''); setModel(null); setDraft(null); setQuery(''); };
    const back = () => {
      if (draft) { setDraft(null); return; }
      if (model && ['knife','gloves','gun'].includes(slot)) { setModel(null); setQuery(''); return; }
      if (slot) reset();
      else if (naming !== null) setNaming(null);
      else if (!saving) onClose();
    };
    const update = next => {
      setSets({ ...sets, [player.id]:next });
    };
    function apply(key, value) {
      const next = { ...equipment };
      for (const team of targets(side, both, key)) {
        next[team] = { ...next[team] };
        if (value) next[team][key] = value;
        else delete next[team][key];
      }
      update(next);
      reset();
    }
    function selectModel(item) {
      if (item.kind === 'agent') return apply('agent', { id:item.id });
      setModel(item);
      setQuery('');
    }
    function selectFinish(kit) {
      const previous = current[slotFor(model)];
      setDraft(previous?.id === model.id && previous.paint === kit.paint ? previous :
        { id:model.id, paint:kit.paint, wear:Math.max(kit.min,Math.min(kit.max,0.01)), seed:0, stattrak:-1 });
    }
    function equipmentCard(key, gun) {
      const chosen = current[key];
      const item = models.find(m => m.id === chosen?.id);
      const finish = item?.finishes.find(k => k.paint === chosen.paint);
      const preview = item || gun || models.find(m => m.kind === key && (key !== 'agent' || m.side === side));
      const note = item ? [gun ? '' : item.title, finish?.title, finish && '#' + finish.paint].filter(Boolean).join(' · ') : 'Не выбрано';
      return h(Card, { key, title:gun?.title || labels[key], note, image:finish?.image || preview?.image,
        selected:!!chosen, click:() => { setSlot(key); if (gun) selectModel(gun); } });
    }
    const grid = children => h('div', { className:'skGrid' }, children);
    function overview() {
      return h(React.Fragment, null,
        h('div', { className:'skRow skPlayers' }, ...players.map(p => button(p.name, () => {
          setPlayer(p); setPreset(''); setNaming(null);
          setSide(teamFor(p));
        }, { key:p.id, 'aria-pressed':p.id === player.id }))),
        h('div', { className:'skRow skTeams' }, ...['t','ct'].map(team =>
          button(team.toUpperCase(), () => setSide(team), { key:team, 'aria-pressed':side === team })),
          h('label', null, h('input', { type:'checkbox', checked:both, onChange:e => setBoth(e.target.checked) }),
            'Оружие, нож и перчатки для обеих сторон',window.FFHint('Обе стороны'))),
        h('div', { className:'skBody' },
          grid(['knife','gloves','agent'].map(key => equipmentCard(key))),
          h('h3', null, 'Оружие игрока',window.FFHint('Оружие игрока')),
          grid([...guns.map(gun => equipmentCard(gun.key,gun)),
            button('+ ' + labels.gun, () => setSlot('gun'), { key:'add', className:'skAdd' })])));
    }

    function picker() {
      const list = model ? [...(model.kind === 'knife' ? [vanilla(model)] : []), ...model.finishes] :
        models.filter(m => m.kind === slot && (slot !== 'agent' || m.side === side));
      const matches = list.filter(item => (item.title + ' #' + (item.paint ?? item.id) + ' ' + (item.key || ''))
        .toLowerCase().includes(query.trim().toLowerCase()));
      const currentItem = current[model ? slotFor(model) : slot];
      return h(React.Fragment, null,
        h('div', { className:'skRow skFilter' },
          h('input', { type:'search', value:query, placeholder:'Поиск по названию или номеру',
            onChange:e => setQuery(e.target.value) }),
          h('small', null, matches.length),
          currentItem && button('Сбросить', () => apply(model ? slotFor(model) : slot, null))),
        h('div', { className:'skBody', key:model?.id || slot },
          matches.length ? grid(matches.map(item => h(Card, {
            key:item.paint ?? item.id, title:item.title, note:'#' + (item.paint ?? item.id), image:item.image,
            rarity:item.rarity, selected:model ? currentItem?.id === model.id && currentItem.paint === item.paint : currentItem?.id === item.id,
            click:() => model ? selectFinish(item) : selectModel(item)
          }))) : h('p', null, 'Ничего не найдено')));
    }

    function detail() {
      const kit = model.finishes.find(k => k.paint === draft.paint) || vanilla(model);
      const set = (key, value) => setDraft({ ...draft, [key]:value });
      const field = (label,key,min,max,step) => h('label',null,h('span',null,label,window.FFHint(label)),h('input',{
        type:'number', step, min, max, value:draft[key],
        onChange:e => set(key,e.target.value === '' ? '' : +e.target.value)
      }));
      return h('div', { className:'skBody skDetail' },
        h(Picture, { image:kit.image }), h('h3',null,kit.title + ' · #' + kit.paint),
        h('div', { className:'skFields' },
          kit.paint !== 0 && field('Износ','wear',kit.min,kit.max,0.000001),
          kit.paint !== 0 && field('Паттерн','seed',0,1000,1),
          model.kind !== 'gloves' && field('StatTrak (−1 выкл.)','stattrak',-1,999999,1)),
        kit.paint !== 0 && h('input',{ type:'range', 'aria-label':'Износ', min:kit.min, max:kit.max,
          value:draft.wear, step:0.000001, onChange:e=>set('wear',+e.target.value) }));
    }
    function presetBar() {
      if (naming !== null) return h(React.Fragment,null,
        h('input',{value:naming, maxLength:48, placeholder:'Название пресета',onChange:e=>setNaming(e.target.value)}),
        button('Сохранить',()=>{const name=naming.trim();setPresets({...presets,[name]:equipment});setPreset(name);setNaming(null);},
          {disabled:!naming.trim() || Object.hasOwn(presets,naming.trim()) && naming.trim()!==preset}),
        button('Отмена',()=>setNaming(null)));
      return h(React.Fragment,null,
        h('select',{value:preset,'aria-label':'Пресет',onChange:e=>{
          const name=e.target.value;
          if(name) update(presets[name]);
          setPreset(name);
        }},h('option',{value:''},'Без пресета'),...Object.keys(presets).map(name=>h('option',{key:name,value:name},
          name + (name===preset && presets[name]!==equipment ? ' *' : '')))),
        button('Сохранить набор',()=>setNaming(preset)),
        button('Удалить',()=>{const next={...presets};delete next[preset];setPresets(next);setPreset('');},{disabled:!preset}));
    }
    async function confirm() {
      setSaving(true);
      try {
        const updated = await window.ff.save({ ...settings, skinPlayers:sets, skinPresets:presets,
          skins:fragment ? settings.skins : true });
        app.setState(state => ({
          settings:updated,
          ...(fragment ? { clipDraft:{...state.clipDraft,skins:true} } : {})
        }));
        onClose();
      } catch(e) { setError(e.message); setSaving(false); }
    }
    const kit = draft && model.finishes.find(k => k.paint === draft.paint);
    const valid = draft && Number.isFinite(draft.wear) && draft.wear >= (kit?.min ?? 0) && draft.wear <= (kit?.max ?? 1)
      && Number.isInteger(draft.seed) && draft.seed >= 0 && draft.seed <= 1000
      && Number.isInteger(draft.stattrak) && draft.stattrak >= -1 && draft.stattrak <= 999999;
    return h('dialog',{className:'skDialog',ref:dialog,'aria-label':'Скины',onCancel:e=>{e.preventDefault();back();}},
      h('div',{className:'skRow skHead'},
        slot && button('← Назад',back),
        h('h2',null,slot ? model?.title || labels[slot] : 'Скины'),
        !slot && player && presetBar(),
        slot && h('small',null,player.name + ' · ' + side.toUpperCase())),
      !player ? h('p',null,'Нет игроков со SteamID') : !models.length ? !error && h('p',null,'Читаем предметы CS2…') :
        draft ? detail() : slot ? picker() : overview(),
      error && h('p',{role:'alert'},error),
      h('div',{className:'skRow skFoot'},
        !slot && h('small',null,'Экспорт со скинами доступен в Pro.'),
        !slot && button('Подтвердить',confirm,{className:'primary',disabled:saving || !player || !models.length || naming!==null}),
        draft && button('Выбрать',()=>apply(slotFor(model),draft),{className:'primary',disabled:!valid}),
        button('Отмена',slot ? reset : onClose,{disabled:saving})));
  }
  Editor.setEnabled = (clips, skins) => clips.map(clip => {
    if (!clip.overrides || !('skins' in clip.overrides)) return clip;
    return { ...clip, overrides:{ ...clip.overrides, skins } };
  });
  window.FFSkinEditor = Editor;
})();
