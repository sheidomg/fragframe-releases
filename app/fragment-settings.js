'use strict';
// «Настройки фрагментов»: вкладки Интерфейс / Запись / Визуал / Игроки, пресеты, область применения
// и вложенные окна «Оформление киллфида», «Камера и оружие», «Кастомное небо».
// Подключённые опции превращаются в команды HLAE 2.193 / CS2 в capture.cjs (visualCommands/captureCommands).
// Опции без команды в HLAE показаны выключенными с пометкой «не подключено».
(function(){
const h=React.createElement;
// Цветокоррекция: пресеты как в grade.cjs; предпросмотр рендерит FFmpeg тем же фильтром, что и экспорт
const GRADE_KEYS=["gradeExposure", "gradeBrightness", "gradeContrast", "gradeSaturation", "gradeGamma", "gradeTemperature", "gradeVibrance"];
const GRADE_PRESETS={neutral:['Нейтрально',[0,0,1,1,1,6500,0]],bright:['Ярче',[0.3,0.04,1.05,1.05,1.08,6500,0.1]],cinema:['Кино',[0,-0.02,1.18,0.92,0.95,6100,0.15]],vivid:['Сочно',[0.1,0,1.12,1.35,1,6500,0.35]],warm:['Тёпло',[0.05,0.01,1.05,1.08,1,5200,0.1]],cold:['Холодно',[0,0,1.08,0.95,1,8200,0.05]]};
class GradePreview extends React.Component{constructor(p){super(p);this.state={pv:null,err:'',busy:false,after:true,maps:[],src:p.map||'',i:0};this.t=null;}
  key(){return GRADE_KEYS.map(k=>this.props.d[k]).join('|')+'|'+this.state.src+'|'+this.state.i;}
  count(){const m=this.state.maps.find(m=>m.id===this.state.src);return m?m.count:3;}
  componentDidMount(){window.ff.gradeMaps().catch(()=>[]).then(maps=>{if(!this.gone)this.setState({maps,src:maps.some(m=>m.id===this.state.src)?this.state.src:''},()=>this.load());});}
  componentDidUpdate(){if(this.last&&this.key()!==this.last){clearTimeout(this.t);this.t=setTimeout(()=>this.load(),250);}}
  componentWillUnmount(){this.gone=true;clearTimeout(this.t);}
  load(){const key=this.last=this.key(),v={};for(const k of GRADE_KEYS)v[k]=this.props.d[k];this.setState({busy:true,err:''});
    window.ff.gradePreview(v,this.state.src?{map:this.state.src,i:this.state.i}:[0.15,0.5,0.85][this.state.i]).then(pv=>{if(!this.gone&&key===this.key())this.setState({pv,busy:false});}).catch(e=>{if(!this.gone)this.setState({busy:false,err:String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'')});});}
  render(){const {pv,src,i,maps,after}=this.state,n=this.count(),go=k=>this.setState({i:(i+k+n)%n});return h('div',{className:'gradePv'},
    h('div',{className:'field ffsField'},h('label',null,'Карта',window.FFHint('Карта')),h('select',{value:src,onChange:e=>this.setState({src:e.target.value,i:0})},h('option',{value:''},'Мой последний клип'),...maps.map(m=>h('option',{key:m.id,value:m.id},m.id)))),
    h('div',{className:'gradeImgs'},pv?h('img',{src:after?pv.after:pv.before,alt:'',className:'gradeImg'}):h('div',{className:'gradeImg gradePh'},this.state.busy?'Рендер кадра…':''),
      h('div',{className:'gradeNav'},h('button',{title:'Предыдущий кадр',onClick:()=>go(-1)},'‹'),h('b',null,(i+1)+' / '+n),h('button',{title:'Следующий кадр',onClick:()=>go(1)},'›'))),
    h('div',{className:'gradeBar'},h('button',{className:'ghost',onClick:()=>this.setState({after:!after})},after?'Показать до':'Показать после'),
      h('small',{className:'muted'},this.state.err||(pv?'Источник: '+pv.source+(this.state.busy?' · обновление…':''):''))));}}
// Влажность и иней живут только в своих фрагментах: из общих настроек они попадали бы в каждый новый
const SURFACE_SWITCHES=['wetEnabled','weaponDrops','weaponFrost'];
const SCENE_KEYS=['snowLayers','weaponDrops','weaponWetness','weaponDropSpeed','weaponDry','weaponRain','weaponFrost','foliageEnabled','foliageStrength','smoothView','smoothBreathing','smoothStrafe','jumpMotion','weaponMotion','weaponMotionPower','weaponMotionInertia','weaponMotionCamera','weaponRecoil','weaponRecoilStyle','weaponRecoilPower','weaponRecoilCamera'];
const KEYS=['bloom',...SCENE_KEYS,...['matPistol','matWeapon','matKnife','matGloves'].flatMap(k=>[k,k+'Color',k+'Glow']),'hud','hudMode','showXray','deathNoticeEnabled','deathNoticeSeconds','recordAudio','recordVoices','overrideCfgEnabled','overrideCfg','captureFps','exposure','fov','skyColorEnabled','skyColor','skyCloudsColor','disableClouds','skyMaterial','smokeColorEnabled','smokeColorT','smokeColorCt','xrayColorEnabled','xrayColorT','xrayColorCt',
  'killfeedColorEnabled','killfeedT','killfeedCt','killfeedStyleEnabled','kfBg','kfBgAlpha','kfLocalBg','kfLocalBgAlpha','kfBorder','kfBorderAlpha','killfeedHighlight','killfeedOnlyPlayer',
  'clearChat','radarMode','radarScale','radarHudScale','radarRotate','radarCentered','povHud','skins','povVoice','povRadio','povRoundDamage','povKillReward','povDeathFeedback','povDamageDirection','povDeafen','povMvpMusic','povPickup','povSoundCircle','povHighlight','povBuymenu','povScoreboard','povHudColor','viewmodelEnabled','vmX','vmY','vmZ','vmFov','vmHand','noflash','fovHandleZoom','recordDepth','playerNames','dof','dofNear','fogEnabled','fogColor','fogStart','fogEnd','fogOpacity','rainEnabled','rainKind','rainIntensity','worldColorEnabled','worldColor','worldColorIntensity','wetEnabled','wetCoverage','wetSpeed','lightningEnabled','lightningIntensity','lightningInterval','showAssists','compactHud','panoramaNoBlur','panoramaNoTextShadow','recordViewmodel','nadeCam','nadeCamDistance','nadeCamHeight','nadeCamSmooth','nadeCamFov','gradeEnabled','gradeExposure','gradeBrightness','gradeContrast','gradeSaturation','gradeGamma','gradeTemperature','gradeVibrance'];
const KF_DEFAULTS={killfeedT:'#eabe54',killfeedCt:'#6f9ce6',kfBg:'#000000',kfBgAlpha:40,kfLocalBg:'#000000',kfLocalBgAlpha:91,kfBorder:'#e10000',kfBorderAlpha:100};
const CAM_DEFAULTS={vmX:1,vmY:1,vmZ:-1,vmFov:68,vmHand:0,noflash:0,fovHandleZoom:true,smoothView:false,smoothBreathing:100,smoothStrafe:70,jumpMotion:false,weaponMotion:false,weaponMotionPower:100,weaponMotionInertia:100,weaponMotionCamera:12,weaponRecoil:false,weaponRecoilStyle:'spring',weaponRecoilPower:100,weaponRecoilCamera:20};
// Небеса, которые есть в файлах CS2 (pak01_dir.vpk, materials/skybox). Подставляются через mirv_sky material.
const SKIES=[['sky_de_dust2','Dust II','#d9b98a','#8fb6d9'],['sky_de_mirage','Mirage','#e7c9a0','#7aa6cf'],['sky_de_nuke','Nuke','#c9d3db','#7d93a8'],
  ['sky_de_vertigo','Vertigo','#dfe8f0','#6f9cc8'],['sky_de_overpass_01','Overpass','#d7d0bd','#7f9fb8'],['sky_de_train03','Train','#b9b6ae','#6b7c8c'],
  ['sky_de_annubis','Anubis','#f0d2a1','#5f95c9'],['sky_hr_aztec_02','Aztec','#b7c4a6','#7a9eb7'],['sky_cbble_sunset','Cobblestone · закат','#f2a65a','#5a4b7a'],
  ['sky_csgo_cloudy01','Облачно','#c4c9cf','#8a96a3'],['sky_overcast_01','Пасмурно','#a9afb5','#6f777f'],['sky_rain_night_01','Ночь · дождь','#3b4656','#0f141b'],
  ['sky_cs15_daylight01_hdr','Дневное CS 1.5','#cfe3f5','#4d86c4'],['sky_ar_baggage_01','Baggage','#d8c6a8','#7c94b0'],['rush_cloudy_01a','Rush · облачно','#bdc3c9','#7f8a96'],
  ['convoy_sky','Convoy','#d3b48c','#7491ad'],['cs_office_45_0','Office · зима','#e9eef2','#a7b4bf'],['light_test_sky_sunset_light','Закат','#ffb36b','#6b4c8c'],
  ['sky_black','Чёрное небо','#111111','#000000']].map(([id,name,a,b])=>({path:'materials/skybox/'+id+'.vmat_c',name,a,b}));
const HUD_MODES=[['demo','Demo HUD'],['deathnotices','Only death notice'],['none','Без HUD']];
const TABS=[['interface','Интерфейс'],['record','Запись'],['visual','Визуал'],['players','Игроки']];
const OFF='Не подключено: в HLAE 2.193 нет команды для этой функции. Не влияет на запись.';
const hudMode=s=>['demo','deathnotices','none'].includes(s.hudMode)?s.hudMode:(s.hud===false?'deathnotices':'demo');
const pick=d=>Object.fromEntries(KEYS.filter(k=>k in d).map(k=>[k,d[k]]));
const cls=(...a)=>a.filter(Boolean).join(' ');
const hexA=(c,a)=>{const v=/^#[0-9a-f]{6}$/i.test(c)?c:'#000000';return v+Math.round(a*2.55).toString(16).padStart(2,'0');};

function open(st,i){
  const s=st.state,c=i>=0?s.clips[i]:null,anySel=s.clips.some(x=>x.sel);
  const draft={...s.settings,...(c?.overrides||{}),start:c?.start??0,end:c?.end??0};
  draft.hudMode=hudMode(draft);draft.playerNames={...(draft.playerNames||{})};
  st.setState({editClip:i,clipDraft:draft,fsTab:'interface',fsScope:i>=0?'one':anySel?'selected':'all',fsPreset:'',fsNaming:null,fsError:'',fsSub:null,fsSnap:null,fsSurface:false});
}

function render(st){
  const s=st.state,d=s.clipDraft,i=s.editClip,set=(k,v)=>st.setState(t=>({clipDraft:{...t.clipDraft,[k]:v},fsError:''}));
  const setMany=o=>st.setState(t=>({clipDraft:{...t.clipDraft,...o},fsError:''}));
  const presets=s.settings.fragmentPresets||{},tab=s.fsTab||'interface';
  const close=()=>st.setState({editClip:null,clipDraft:null,fsError:'',fsNaming:null,fsSub:null});
  const fail=e=>st.setState({fsError:e.message||String(e)});
  const openSub=k=>st.setState(t=>({fsSub:k,fsSnap:{...t.clipDraft}}));
  const cancelSub=()=>st.setState(t=>({fsSub:null,clipDraft:t.fsSnap||t.clipDraft,fsSnap:null}));
  const okSub=()=>st.setState({fsSub:null,fsSnap:null});

  // --- примитивы ---
  const glyph=path=>h('svg',{viewBox:'0 0 24 24',width:16,height:16,stroke:'currentColor',strokeWidth:1.75,strokeLinejoin:'round',strokeLinecap:'round',fill:'none','aria-hidden':true},h('path',{d:path}));
  const tag=()=>h('span',{className:'ffsTag',title:OFF},'не подключено');
  const check=(label,k,extra)=>h('label',{className:'check ffsCheck'},h('input',{type:'checkbox',checked:!!d[k],onChange:e=>set(k,e.target.checked)}),label,window.FFHint(label),extra);
  const offCheck=label=>h('label',{className:'check ffsCheck dim'},h('input',{type:'checkbox',disabled:true}),label,tag());
  const field=(label,control,extra)=>h('div',{className:'field ffsField'},h('label',null,label,window.FFHint(label),extra),control);
  const offField=(label,text)=>field(label,h('button',{className:'ffsLink',disabled:true,title:OFF},h('span',null,text),h('span',null,'›')),tag());
  const linkField=(label,text,fn,active)=>field(label,h('button',{className:cls('ffsLink',active&&'on'),onClick:fn},h('span',null,text),h('span',null,'›')));
  const offSelect=(label,text)=>field(label,h('select',{disabled:true,title:OFF},h('option',null,text)),tag());
  const section=(title,desc,...body)=>h('div',{className:'ffsSection'},h('h4',null,title),desc?h('p',null,desc):null,...body);
  const grid=(n,...items)=>h('div',{className:'ffsGrid ffsGrid'+n},...items);
  const num=(k,min,max,step)=>h('input',{type:'number',min,max,step,value:d[k],onChange:e=>set(k,e.target.value===''?0:+e.target.value)});
  // Поле с диапазоном рядом с названием, как «Туман: Начало 0–10000»
  const numf=(label,k,min,max,step,on=true,scale=1)=>field(label,h('input',{type:'number',min,max,step,disabled:!on,value:d[k]===''?'':+((d[k]??0)*scale).toFixed(3),
    onChange:e=>set(k,e.target.value===''?'':+e.target.value/scale),onBlur:()=>{const v=(+d[k]||0)*scale;set(k,Math.min(max,Math.max(min,v))/scale);}}),h('span',{className:'ffsRange'},String(min).replace('.',',')+'–'+String(max).replace('.',',')));
  const block=(label,k,...body)=>h('div',{className:'ffsSection'},check(label,k),h('div',{className:cls('ffsGrid ffsGrid2',!d[k]&&'dim')},...body));
  const fold=(title,note,...body)=>h('details',{className:'ffsFold'},h('summary',null,h('b',null,title),note?h('small',null,note):null),h('div',{className:'ffsFoldBody'},...body));
  const swatch=(k,on=true)=>{const v=d[k]??'#808080';return h('div',{className:'ffsColorRow'},
    h('input',{type:'color',value:/^#[0-9a-f]{6}$/i.test(v)?v:'#000000',disabled:!on,onChange:e=>set(k,e.target.value)}),
    h('input',{type:'text',value:v,disabled:!on,maxLength:7,spellCheck:false,onChange:e=>set(k,e.target.value.trim())}));};
  const color=(sub,k,on)=>h('div',{className:cls('ffsColor',!on&&'dim')},h('small',null,sub,window.FFHint(sub)),swatch(k,on));
  const colorRow=(label,k,a,b,extra)=>h('div',{className:'ffsColorLine'},
    h('label',{className:'check ffsCheck'},h('input',{type:'checkbox',checked:!!d[k],onChange:e=>set(k,e.target.checked)}),label,window.FFHint(label)),
    color(a[0],a[1],d[k]),color(b[0],b[1],d[k]),h('div',null,extra||null));
  const slider=(label,k)=>h('div',{className:'ffsSlider'},h('div',{className:'ffsSliderHead'},h('small',null,label,window.FFHint(label)),h('b',null,d[k]+'%')),
    h('input',{type:'range',min:0,max:100,step:1,value:d[k],onChange:e=>set(k,+e.target.value)}));

  // --- вкладки ---
  const warn=()=>h('span',{className:'ffsTag warn',title:'Команда есть в CS2/HLAE, но запись с ней ещё не проверялась в игре'},'проверить в игре');
  const interfaceTab=()=>section('Интерфейс','Отвечает за X-Ray, assists и HUD демки в кадре.',
    grid(3,
      field('HUD',h('select',{value:hudMode(d),onChange:e=>{const m=e.target.value;setMany({hudMode:m,hud:m!=='deathnotices'})}},...HUD_MODES.map(([v,t])=>h('option',{key:v,value:v},t)))),
      field('Радар',h('select',{value:d.radarMode||'player',onChange:e=>set('radarMode',e.target.value)},
        ...[['player','Профиль игрока'],['off','Скрыт'],['round','Круглый'],['square','Квадратный']].map(([value,label])=>h('option',{key:value,value},label)))),
      h('div',{className:'ffsAlign'},check('Очищать чат','clearChat'))),
    grid(2,
      h('div',null,check('Показывать X-Ray','showXray'),
        check('Изменить длительность death notices','deathNoticeEnabled'),
        d.deathNoticeEnabled?h('div',{className:'ffsSub'},numf('Длительность, сек.','deathNoticeSeconds',1,60,0.5)):null),
      h('div',null,check('Показывать ассисты','showAssists',warn()),check('Компактный HUD','compactHud'),check('Показывать камеру гранат','nadeCam',warn()),
        d.nadeCam?h('div',{className:'ffsSub ffsGrid ffsGrid2'},rng('Расстояние','nadeCamDistance',30,600,5),rng('Высота','nadeCamHeight',-100,300,5),rng('Сглаживание, с','nadeCamSmooth',0,2,0.05,v=>v.toFixed(2)),rng('FOV','nadeCamFov',40,130,1),h('small',{className:'muted'},'После броска игрока камера летит за гранатой и возвращается в POV через 0,5 с после разрыва.')):null)),
    d.radarMode==='off'?null:fold('Вид радара','масштаб, размер, вращение',
      grid(2,rng('Масштаб радара','radarScale',.25,1,.05,v=>(v??.4).toFixed(2)),rng('Размер радара','radarHudScale',.8,1.3,.05,v=>(v??1).toFixed(2)),
        check('Радар вращается','radarRotate'),check('Игрок всегда в центре','radarCentered')),
      d.radarMode==='player'?h('button',{title:'В демке настроек радара нет. Если есть файл cs2_machine_convars.vcfg этого игрока, радар будет точно как у него. Без файла берётся масштаб выше.',onClick:async()=>{
        try{const ids=[...new Set(targets().map(n=>s.clips[n].pov||s.player))];
          if(ids.length!==1)throw Error('Выберите один POV для импорта радара');
          const n=await api().importRadar(ids[0]);if(n)st.setState({fsError:'',radarSaved:ids[0]});
        }catch(e){fail(e);}
      }},s.radarSaved&&targets().every(n=>(s.clips[n].pov||s.player)===s.radarSaved)?'Радар игрока импортирован ✓':'Импорт радара игрока (.vcfg)'):null),
    fold('HUD как у игрока',d.povHud!==false?'включён':'выключен',
      check('HUD как у игрока (mirv_pov)','povHud'),
      d.povHud!==false?h(React.Fragment,null,
        grid(2,field('Цвет HUD',h('select',{value:d.povHudColor??8,onChange:e=>set('povHudColor',+e.target.value)},...[[0, "Цвет игрока (как в CS2)"], [1, "Белый"], [2, "Ярко-белый"], [3, "Светло-голубой"], [4, "Синий"], [5, "Фиолетовый"], [6, "Красный"], [7, "Оранжевый"], [8, "Жёлтый"], [9, "Зелёный"], [10, "Бирюзовый"]].map(([v,t])=>h('option',{key:v,value:v},t)))),
          field('Голоса в POV',h('select',{value:d.povVoice||'team',onChange:e=>set('povVoice',e.target.value)},h('option',{value:'team'},'Команда игрока'),h('option',{value:'all'},'Все'),h('option',{value:'enemy'},'Противники'),h('option',{value:'off'},'Выкл.')),h('span',{className:'ffsHint'},'нужна запись голосов'))),
        grid(2,...[['Радио и реплики гранат','povRadio'],['Урон за раунд','povRoundDamage'],['Награда за килл','povKillReward'],['Экран смерти','povDeathFeedback'],['Направление урона','povDamageDirection'],['Звон от флешки/HE','povDeafen'],['MVP-музыка','povMvpMusic'],['Подсказки подбора','povPickup'],['Круги звука на радаре','povSoundCircle'],['Подсветка игрока в топ-HUD','povHighlight'],['Меню закупки (из демки)','povBuymenu'],['Таблица счёта (из демки)','povScoreboard']].map(([t,k])=>h('div',{key:k},check(t,k))))):null),
    fold('Скины',d.skins?'включены':'выключены',
      check('Применять выбранные скины','skins'),h('button',{onClick:()=>st.setState({skinEditor:'fragment'})},'Настроить скины')));

  const recordTab=()=>h(React.Fragment,null,
    section('Звук','Отвечает за запись звука игры и голосов игроков внутри фрагментов.',
      grid(2,check('Записывать аудио','recordAudio'),check('Голоса игроков','recordVoices'))),
    section('Видео','Сохраняет глубину отдельным файлом depth.mp4 рядом с клипом (HLAE mirv_streams depth) для монтажа.',
      grid(2,check('Сохранять глубину','recordDepth',h('span',{className:'ffsTag warn',title:'Команда есть в HLAE, но запись ещё не проверялась в игре'},'проверить в игре')),check('Viewmodel отдельно (ProRes 4444, альфа)','recordViewmodel',h('span',{className:'ffsTag warn',title:'Команда есть в CS2/HLAE, но запись с ней ещё не проверялась в игре'},'проверить в игре')))),
    section('Игра','Команды, которые будут применены в CS2 во время запуска каждого фрагмента.',
      check('Override CFG','overrideCfgEnabled'),
      d.overrideCfgEnabled?h('div',{className:'ffsSub'},
        h('textarea',{className:'ffsCfg',rows:6,spellCheck:false,placeholder:'cl_showfps 0\nr_drawtracers_firstperson 0',value:d.overrideCfg,onChange:e=>set('overrideCfg',e.target.value)}),
        h('div',{className:'help'},'Одна команда в строке, без ; и кавычек. Строки с // пропускаются. Запрещены quit, exec, bind, alias, playdemo, demo_*, host_*, mirv_streams, mirv_cmd и другие команды, ломающие запись.')):null));

  const blurOptions=()=>{const fps=s.settings.fps,list=[...new Set([fps,d.captureFps,240,480,600,900,960,1200])].filter(v=>v>=fps).sort((a,b)=>a-b);
    return list.map(v=>h('option',{key:v,value:v},v===fps?'Выкл ('+fps+' FPS)':v+' FPS'));};
  const skyName=SKIES.find(x=>x.path===d.skyMaterial)?.name||(d.skyMaterial?d.skyMaterial.split('/').pop().replace(/\.vmat_c$/,'').replace(/^cschrono_/,'').replace(/_/g,' '):'Не выбрано');
  const envOn=!!(d.fogEnabled||d.rainEnabled||d.wetEnabled||d.lightningEnabled||d.worldColorEnabled||d.weaponDrops||d.weaponFrost||d.foliageEnabled);const envName=envOn?[d.rainEnabled&&(d.rainKind==='snow'?'снег':'дождь'),(d.wetEnabled||d.weaponDrops)&&'влажность',d.weaponFrost&&'иней',d.lightningEnabled&&'молнии',d.fogEnabled&&'туман',d.worldColorEnabled&&'цвет мира',d.foliageEnabled&&'листва'].filter(Boolean).join(', '):'Не выбрано';
  const materialGroups=[['matKnife','Нож'],['matWeapon','Основное оружие'],['matPistol','Пистолеты'],['matGloves','Перчатки']];
  const materialCount=materialGroups.filter(([k])=>d[k]&&d[k]!=='original').length;
  const FINISHES=[['neon','Свечение'],['shift','Перелив'],['metal','Металл'],['plasma','Плазма'],['fire','Огонь'],['blood','Кровь'],['toxic','Токсичный'],['galaxy','Галактика'],['gold','Золото'],['diamond','Алмаз'],['sakura','Сакура'],['void','Пустота']];
  const materialsSub=()=>sub('Материалы',h(React.Fragment,null,
    ...materialGroups.map(([k,label])=>{const on=!!d[k]&&d[k]!=='original';return h('div',{key:k,className:'ffsSection'},
      h('label',{className:'check ffsCheck'},h('input',{type:'checkbox',checked:on,onChange:e=>{const last={...(s.fsFinish||{})};if(on)last[k]=d[k];st.setState({fsFinish:last});set(k,e.target.checked?last[k]||'neon':'original');}}),label,window.FFHint('Покрытие')),
      h('div',{className:cls('ffsGrid ffsGrid3',!on&&'dim')},
        field('Эффект',h('select',{value:on?d[k]:s.fsFinish?.[k]||'neon',disabled:!on,onChange:e=>set(k,e.target.value)},...FINISHES.map(([v,n])=>h('option',{key:v,value:v},n)))),
        field('Цвет',swatch(k+'Color',on)),
        numf('Свечение',k+'Glow',0,12,0.5,on,6)));}),
    h('div',{className:'help'},'Применяется к оружию и рукам наблюдаемого игрока при экспорте. Капли и иней: «Окружение → Эффекты поверхностей».')),
    h('button',{onClick:()=>setMany({matPistol:'original',matWeapon:'original',matKnife:'original',matGloves:'original'})},'Сбросить'));
  const camOn=!!(d.viewmodelEnabled||d.noflash>0||d.smoothView||d.jumpMotion||d.weaponMotion||d.weaponRecoil);
  const visualTab=()=>h(React.Fragment,null,
    section('Эффекты','Motion blur, DOF, эффекты камеры, цветокоррекция и окружение.',
      grid(3,
        field('Motion blur',h('select',{value:d.captureFps,onChange:e=>set('captureFps',+e.target.value)},...blurOptions())),
        field('DOF (ReShade)',h('select',{value:d.dof||'off',onChange:e=>set('dof',e.target.value)},...[['off','Off'],['soft','Soft'],['universal','Universal'],['strong','Strong']].map(([v,t])=>h('option',{key:v,value:v},t))),h('span',{className:'ffsRight'},h('label',{className:cls('check ffsMini',(d.dof||'off')==='off'&&'dim')},h('input',{type:'checkbox',checked:!!d.dofNear,disabled:(d.dof||'off')==='off',onChange:e=>set('dofNear',e.target.checked)}),'Near DOF',window.FFHint('Near DOF')))),
        linkField('Цветокоррекция',d.gradeEnabled?'Включена':'Не выбрано',()=>openSub('grade'),!!d.gradeEnabled),
        field('FOV',h('input',{type:'number',min:60,max:130,placeholder:'90 (по умолчанию)',value:d.fov||'',onChange:e=>set('fov',e.target.value===''?0:Math.round(+e.target.value))})),
        linkField('Окружение',envName,()=>openSub('env'),envOn),
        rng('Bloom · ReShade','bloom',0,2,.05,v=>Math.round((v||0)*100)+'%'),
        linkField('Камера и оружие',camOn?'Настроено':'Не выбрано',()=>openSub('camera'),camOn),
        linkField('Материалы',materialCount?'Настроено · '+materialCount:'Исходные',()=>openSub('materials'),!!materialCount),
        d.captureFps>s.settings.fps?field('Размытие движения: '+Math.round(d.exposure*100)+'%',h('input',{type:'range',min:0.1,max:1,step:0.05,value:Math.min(1,d.exposure),onChange:e=>set('exposure',+e.target.value)})):h('div',null))),
    section('Внутриигровые цвета','Цвета неба, киллфида, смоков и X-Ray.',
      colorRow('Менять цвет неба','skyColorEnabled',['Небо','skyColor'],['Облака','skyCloudsColor'],
        linkField('Кастомное небо',skyName,()=>openSub('sky'),!!d.skyMaterial)),
      h('div',{className:'ffsCloud'},check('Отключить облака','disableClouds')),
      colorRow('Менять цвет киллфида','killfeedColorEnabled',['T','killfeedT'],['CT','killfeedCt'],
        linkField('Оформление киллфида',d.killfeedStyleEnabled?'Настроено':'Настроить киллфид',()=>openSub('killfeed'),d.killfeedStyleEnabled)),
      colorRow('Менять цвет смоков','smokeColorEnabled',['T','smokeColorT'],['CT','smokeColorCt']),
      colorRow('Менять цвет X-Ray','xrayColorEnabled',['T','xrayColorT'],['CT','xrayColorCt'])));

  const players=st.d()?.players||[],names=d.playerNames||{},overriding=Object.keys(names).length>0||!!s.fsPlayersOn;
  const setName=(id,v)=>{const n={...names};if(v)n[id]=v;else delete n[id];set('playerNames',n);};
  const playersTab=()=>section('Игроки','Переопределяет ники игроков в killfeed и над головами (HLAE mirv_replace_name).',
    h('label',{className:'check ffsCheck'},h('input',{type:'checkbox',checked:overriding,onChange:e=>{if(e.target.checked)st.setState({fsPlayersOn:true});else{st.setState({fsPlayersOn:false});set('playerNames',{});}}}),'Override player options',window.FFHint('Override player options')),
    overriding?h('div',{className:'ffsPlayers'},...players.map(p=>h('div',{key:p.id,className:'ffsPlayer'},
      h('div',{className:'ffsPlayerName'},h('b',null,p.name),h('small',null,p.id)),
      h('input',{type:'text',maxLength:32,placeholder:'Новый ник',value:names[p.id]||'',onChange:e=>setName(p.id,e.target.value)}))),
      h('div',{className:'help'},'Пустое поле — ник без изменений. Допустимы буквы, цифры, пробел и _ . - [ ] ( ) | ! ? + * # @, до 32 символов.')):null);

  // --- вложенные окна ---
  const sub=(title,body,extraFoot)=>h('div',{className:'modalShade ffsSubShade',onClick:e=>{if(e.target===e.currentTarget)cancelSub();}},
    h('div',{className:'fragmentModal ffsSubModal',role:'dialog','aria-label':title},
      h('div',{className:'modalHead'},h('h2',null,title)),
      h('div',{className:'ffsBody'},body),
      h('div',{className:'modalFoot'},extraFoot||null,h('div',{className:'spacer'}),h('button',{className:'primary',onClick:okSub},'Подтвердить'),h('button',{onClick:cancelSub},'Отмена'))));

  const killfeedSub=()=>{const on=d.killfeedStyleEnabled,tc=d.killfeedColorEnabled?d.killfeedT:'#eabe54',cc=d.killfeedColorEnabled?d.killfeedCt:'#6f9ce6';
    const row=(local,a,b,aw,bw)=>h('div',{className:'kfRow',style:{background:on?hexA(local?d.kfLocalBg:d.kfBg,local?d.kfLocalBgAlpha:d.kfBgAlpha):(local?'#000000e8':'#00000066'),
      boxShadow:local?'inset 0 0 0 2px '+(on?hexA(d.kfBorder,d.kfBorderAlpha):'#e10000'):'none'}},
      h('b',{style:{color:aw}},a),h('span',{className:'kfGun'},local?'AK-47':'AWP'),h('b',{style:{color:bw}},b));
    return sub('Оформление киллфида',h(React.Fragment,null,
      h('div',{className:'kfPreview'},row(false,'player2','player1',cc,tc),row(true,'player1','player2',tc,cc)),
      h('div',{className:'kfGrid'},
        h('div',null,
          check('Менять цвет ников T / CT','killfeedColorEnabled'),
          h('div',{className:cls(!d.killfeedColorEnabled&&'dim')},h('small',null,'T'),swatch('killfeedT',d.killfeedColorEnabled),h('small',null,'CT'),swatch('killfeedCt',d.killfeedColorEnabled)),
          check('Только убийства записываемого игрока','killfeedOnlyPlayer'),
          check('Выделять убийства записываемого игрока','killfeedHighlight'),
          check('Отключить размытие фона','panoramaNoBlur',h('span',{className:'ffsTag warn',title:'Команда есть в CS2/HLAE, но запись с ней ещё не проверялась в игре'},'проверить в игре')),check('Отключить тени ников','panoramaNoTextShadow',h('span',{className:'ffsTag warn',title:'Команда есть в CS2/HLAE, но запись с ней ещё не проверялась в игре'},'проверить в игре'))),
        h('div',null,
          check('Свои фон и рамка','killfeedStyleEnabled'),
          h('div',{className:cls('kfStyle',!on&&'dim')},
            h('div',{className:'kfLine'},h('small',null,'Обычный фон'),swatch('kfBg',on),slider('Непрозрачность','kfBgAlpha')),
            h('div',{className:'kfLine'},h('small',null,'Фон выделения'),swatch('kfLocalBg',on),slider('Непрозрачность','kfLocalBgAlpha')),
            h('div',{className:'kfLine'},h('small',null,'Рамка выделения'),swatch('kfBorder',on),slider('Непрозрачность','kfBorderAlpha')))))),
      h('button',{onClick:()=>setMany({...KF_DEFAULTS,killfeedColorEnabled:false,killfeedStyleEnabled:false,killfeedHighlight:true})},'Сбросить'));};

  const rng=(label,k,min,max,step,fmt)=>field((k==='nadeCamHeight'?'Высота гранаты':label)+': '+(fmt?fmt(d[k]):d[k]),h('input',{type:'range',min,max,step,value:d[k],onChange:e=>set(k,+e.target.value)}));
  const same=v=>GRADE_KEYS.every((g,i)=>Math.abs((d[g]??GRADE_PRESETS.neutral[1][i])-v[i])<1e-6);
  const gradeName=Object.entries(GRADE_PRESETS).find(([,[,v]])=>same(v))?.[0]||'custom';
  const applyGrade=(k,on=true)=>setMany({gradeEnabled:on,...Object.fromEntries(GRADE_KEYS.map((g,i)=>[g,GRADE_PRESETS[k][1][i]]))});
  const gradeSub=()=>sub('Настройка цветокора',h(React.Fragment,null,
    check('Включить цветокоррекцию','gradeEnabled'),
    h(GradePreview,{d,map:st.d()?.map||''}),
    field('Пресеты цветокора',h('select',{value:gradeName,onChange:e=>e.target.value!=='custom'&&applyGrade(e.target.value)},...Object.entries(GRADE_PRESETS).map(([k,[n]])=>h('option',{key:k,value:k},n)),h('option',{value:'custom',disabled:true},'Свои значения'))),
    fold('Ручная настройка','экспозиция, контраст, цвет',
      h('div',{className:'ffsGrid ffsGrid2'},...[
        ['Яркость','gradeBrightness',-0.5,0.5,0.01,v=>(v>0?'+':'')+Math.round(v*100)],['Экспозиция','gradeExposure',-2,2,0.05,v=>(v>0?'+':'')+v.toFixed(2)+' EV'],
        ['Контраст','gradeContrast',0.5,2,0.01,v=>Math.round(v*100)+'%'],['Насыщенность','gradeSaturation',0,3,0.01,v=>Math.round(v*100)+'%'],
        ['Температура','gradeTemperature',2000,12000,100,v=>v+' K'],['Гамма','gradeGamma',0.5,2,0.01,v=>v.toFixed(2)],
        ['Вибранс','gradeVibrance',-1,1,0.01,v=>(v>0?'+':'')+Math.round(v*100)]].map(([label,k,min,max,step,fmt])=>field(label+': '+fmt(d[k]),h('input',{key:k,type:'range',min,max,step,value:d[k],onChange:e=>setMany({gradeEnabled:true,[k]:+e.target.value})}))))),
    h('div',{className:'help'},'Применяется к готовому видео. Предпросмотр строится тем же фильтром, что и экспорт.')),
    h('button',{onClick:()=>applyGrade('neutral',false)},'Сбросить'));

  const wet=!!(d.weaponDrops||d.wetEnabled),surfOn=wet||!!d.weaponFrost||!!d.foliageEnabled||!!s.fsSurface;
  const surfaceKind=d.weaponFrost?(wet?'both':'frost'):'wet';
  const setSurface=kind=>setMany({weaponFrost:kind!=='wet',...(kind==='frost'?{weaponDrops:false,wetEnabled:false}:wet?{}:{weaponDrops:true})});
  const envSub=()=>sub('Окружение',h(React.Fragment,null,
    h('div',{className:'ffsSection'},grid(2,
      field('Частицы',h('select',{value:d.rainEnabled?d.rainKind||'rain':'',onChange:e=>setMany(e.target.value?{rainEnabled:true,rainKind:e.target.value}:{rainEnabled:false})},h('option',{value:''},'Не выбрано'),h('option',{value:'rain'},'Дождь'),h('option',{value:'snow'},'Снег'))),
      d.rainEnabled?d.rainKind==='snow'?numf('Слои снега','snowLayers',1,6,1):numf('Интенсивность дождя','rainIntensity',0,3,0.05):null)),
    block('Молнии','lightningEnabled',numf('Яркость молний','lightningIntensity',0,8,0.1,d.lightningEnabled),numf('Интервал молний, с','lightningInterval',1,60,1,d.lightningEnabled)),
    block('Цвет мира','worldColorEnabled',field('Цвет мира',swatch('worldColor',d.worldColorEnabled)),numf('Интенсивность цвета мира','worldColorIntensity',0,1,0.05,d.worldColorEnabled)),
    block('Туман','fogEnabled',field('Цвет тумана',swatch('fogColor',d.fogEnabled)),numf('Максимальная плотность тумана','fogOpacity',0,1,0.05,d.fogEnabled),numf('Начало тумана','fogStart',0,20000,10,d.fogEnabled),numf('Конец тумана','fogEnd',1,20000,10,d.fogEnabled)),
    h('div',{className:'ffsSection'},
      h('label',{className:'check ffsCheck'},h('input',{type:'checkbox',checked:surfOn,onChange:e=>{st.setState({fsSurface:e.target.checked});setMany(e.target.checked?{weaponDrops:true}:{weaponDrops:false,wetEnabled:false,weaponFrost:false,foliageEnabled:false,foliageStrength:10});}}),'Эффекты поверхностей',window.FFHint('Эффекты поверхностей')),
      surfOn?h(React.Fragment,null,
        grid(2,field('Эффект',h('select',{value:surfaceKind,onChange:e=>setSurface(e.target.value)},h('option',{value:'wet'},'Влажность поверхностей'),h('option',{value:'frost'},'Иней на моделях'),h('option',{value:'both'},'Влажность и иней'))),
          surfaceKind==='frost'?h('div',{className:'help ffsAlign'},'Иней ложится на оружие и перчатки. Силу инея игра не настраивает.')
            :h('div',{className:'ffsAlign ffsPair'},check('Оружие и руки','weaponDrops'),check('Пол','wetEnabled'))),
        surfaceKind==='frost'?null:grid(2,
          numf('Покрытие влажностью: оружие','weaponWetness',0,1,0.05,d.weaponDrops),numf('Покрытие влажностью: пол','wetCoverage',0,1,0.05,d.wetEnabled),
          numf('Скорость анимации капель','weaponDropSpeed',0,3,0.05,d.weaponDrops),numf('Скорость ряби на полу','wetSpeed',0,3,0.05,d.wetEnabled),
          numf('Интенсивность сухой поверхности','weaponDry',0,1,0.05,d.weaponDrops),numf('Интенсивность дождя на поверхностях','weaponRain',0,2.5,0.05,wet)),
        grid(2,field('Интенсивность колебания листвы',h('input',{type:'number',min:0,max:20,step:1,value:d.foliageEnabled?d.foliageStrength:10,onChange:e=>{const v=Math.min(20,Math.max(0,+e.target.value||0));setMany({foliageStrength:v,foliageEnabled:v!==10});}}),h('span',{className:'ffsRange'},'0–20')),
          h('div',{className:'help ffsAlign'},'Скорость капель 0: стоят на месте. Листва 10: как в игре.'))):null)));
  const cameraSub=()=>sub('Камера и оружие',h(React.Fragment,null,
    block('Smooth View','smoothView',numf('Сила дыхания, %','smoothBreathing',0,200,5,d.smoothView),numf('Сила наклона при стрейфе, %','smoothStrafe',0,100,5,d.smoothView)),
    h('div',{className:'ffsSection'},check('Прыжки и падения','jumpMotion')),
    block('Движение оружия','weaponMotion',numf('Сила, %','weaponMotionPower',0,200,5,d.weaponMotion),numf('Инерция при поворотах, %','weaponMotionInertia',0,200,5,d.weaponMotion),numf('Влияние на камеру, %','weaponMotionCamera',0,100,1,d.weaponMotion)),
    block('Отдача оружия','weaponRecoil',field('Стиль',h('select',{value:d.weaponRecoilStyle||'spring',disabled:!d.weaponRecoil,onChange:e=>set('weaponRecoilStyle',e.target.value)},h('option',{value:'spring'},'Пружинистый'),h('option',{value:'soft'},'Мягкий'),h('option',{value:'sharp'},'Резкий'))),numf('Сила, %','weaponRecoilPower',0,200,5,d.weaponRecoil),numf('Влияние на камеру, %','weaponRecoilCamera',0,100,1,d.weaponRecoil)),
    h('div',{className:'ffsSection'},check('Своё положение оружия (viewmodel)','viewmodelEnabled'),
      h('div',{className:cls('ffsGrid ffsGrid3',!d.viewmodelEnabled&&'dim')},
        numf('Смещение X','vmX',-5,5,0.5,d.viewmodelEnabled),numf('Смещение Y','vmY',-5,5,0.5,d.viewmodelEnabled),numf('Смещение Z','vmZ',-5,5,0.5,d.viewmodelEnabled),
        numf('FOV оружия','vmFov',40,90,1,d.viewmodelEnabled),
        field('Рука',h('select',{value:d.vmHand,disabled:!d.viewmodelEnabled,onChange:e=>set('vmHand',+e.target.value)},h('option',{value:0},'Правая'),h('option',{value:1},'Левая'))))),
    h('div',{className:'ffsSection'},
      rng('Ослабление вспышек','noflash',0,1,0.05,v=>Math.round(v*100)+'%'),
      check('Не менять FOV при прицеливании (AWP, Scout)','fovHandleZoom'))),
    h('button',{onClick:()=>setMany({...CAM_DEFAULTS,viewmodelEnabled:false})},'Сбросить'));

  const skySub=()=>sub('Кастомные skybox',h(window.FFSkyGallery,{value:d.skyMaterial,set:v=>set('skyMaterial',v),stock:SKIES}));

  // --- пресеты ---
  const choosePreset=name=>{if(name==='__new__'){st.setState({fsNaming:''});return;}
    if(!name){st.setState({fsPreset:''});return;}
    const p=presets[name]||{};st.setState(t=>({fsPreset:name,fsError:'',clipDraft:{...t.clipDraft,...p,hudMode:hudMode({...t.clipDraft,...p})}}));};
  const persist=async next=>{try{const settings=await api().save({...st.state.settings,fragmentPresets:next});st.setState({settings});return true;}catch(e){fail(e);return false;}};
  const savePreset=()=>{const name=(s.fsNaming||'').trim();
    if(!name||name.length>40){fail(Error('Название пресета: 1–40 символов'));return;}
    persist({...presets,[name]:pick(d)}).then(ok=>ok&&st.setState({fsPreset:name,fsNaming:null,message:'Пресет «'+name+'» сохранён'}));};
  const deletePreset=()=>{if(!s.fsPreset)return;const next={...presets};delete next[s.fsPreset];persist(next).then(ok=>ok&&st.setState({fsPreset:''}));};

  // --- применение ---
  const targets=()=>s.fsScope==='one'?[i]:s.clips.map((c,n)=>s.fsScope==='all'||c.sel?n:-1).filter(n=>n>=0);
  const confirm=async()=>{
    try{
      if(s.fsScope==='one'&&(!Number.isSafeInteger(d.start)||!Number.isSafeInteger(d.end)||d.start<128||d.end<=d.start||d.end>st.d().maxTick))throw Error('Некорректные границы фрагмента');
      const t=targets();if(!t.length)throw Error('Нет выбранных фрагментов');
      const overrides=pick(d);
      await api().validateFragment({...s.settings,...overrides});
      const scene=s.fsScope==='all'?Object.fromEntries(Object.entries(overrides).filter(([k])=>!SURFACE_SWITCHES.includes(k)&&/^(sky|disableClouds|smoke|xray|fog|rain|wet|lightning|radar|weaponD|weaponWetness|weaponRain|weaponFrost|foliage|worldColor|snow)/.test(k))):{};
      st.setState(x=>({settings:{...x.settings,...scene},clips:x.clips.map((c,n)=>!t.includes(n)?c:{...c,...(x.fsScope==='one'?{start:d.start,end:d.end}:{}),overrides:{...c.overrides,...overrides}}),editClip:null,clipDraft:null,fsError:'',message:'Настройки применены: фрагментов '+t.length}));
    }catch(e){fail(e);}
  };
  const selCount=s.clips.filter(c=>c.sel).length;
  const scopeOptions=[...(i>=0?[['one','Только фрагмент '+(i+1)]]:[]),['all','Все фрагменты ('+s.clips.length+')'],['selected','Выбранные фрагменты ('+selCount+')']];

  return h(React.Fragment,null,h('div',{className:'modalShade',onKeyDown:e=>{if(e.key==='Escape'){s.fsSub?cancelSub():close();}}},h('div',{className:'fragmentModal ffsModal',role:'dialog','aria-label':'Настройки фрагментов'},
    h('div',{className:'modalHead'},h('h2',null,'Настройки фрагментов'),h('div',{className:'spacer'}),
      s.fsNaming!==null
        ?h('div',{className:'ffsPreset'},h('input',{autoFocus:true,maxLength:40,placeholder:'Название нового пресета',value:s.fsNaming,onChange:e=>st.setState({fsNaming:e.target.value}),onKeyDown:e=>{if(e.key==='Enter')savePreset();if(e.key==='Escape'){e.stopPropagation();st.setState({fsNaming:null});}}}),
          h('button',{className:'primary',onClick:savePreset},'Сохранить'),h('button',{onClick:()=>st.setState({fsNaming:null})},'×'))
        :h('div',{className:'ffsPreset'},window.FFHint('Пресет'),h('select',{value:s.fsPreset||'',onChange:e=>choosePreset(e.target.value)},h('option',{value:''},'Без пресета'),h('option',{value:'__new__'},'＋ Создать новый пресет'),...Object.keys(presets).map(n=>h('option',{key:n,value:n},n))),
          h('button',{className:'ffsIcon',title:s.fsPreset?'Перезаписать пресет «'+s.fsPreset+'»':'Сохранить как новый пресет',onClick:()=>s.fsPreset?persist({...presets,[s.fsPreset]:pick(d)}).then(ok=>ok&&st.setState({message:'Пресет «'+s.fsPreset+'» обновлён'})):st.setState({fsNaming:''})},glyph('M4 3h13l4 4v14H3V3Z M7 3v6h9V3 M7 21v-8h10v8')),
          h('button',{className:'ffsIcon',title:'Удалить выбранный пресет',disabled:!s.fsPreset,onClick:deletePreset},glyph('M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7')))),
    h('div',{className:'ffsTop'},
      h('p',{className:'ffsLead'},'Эти настройки будут применены к выбранным существующим фрагментам.'),
      i>=0&&s.fsScope==='one'?h('div',{className:'ffsBounds'},
        field('Начальный тик',h('input',{type:'number',value:d.start,onChange:e=>set('start',+e.target.value)})),
        field('Конечный тик',h('input',{type:'number',value:d.end,onChange:e=>set('end',+e.target.value)})),
        h('span',{className:'tag'},Math.max(0,(d.end-d.start)/64).toFixed(2)+' c')):null,
      h('div',{className:'ffsTabs',role:'tablist'},...TABS.map(([k,t])=>h('button',{key:k,role:'tab','aria-selected':tab===k,className:tab===k?'active':'',onClick:()=>st.setState({fsTab:k})},t)))),
    h('div',{className:'ffsBody',key:tab},tab==='interface'?interfaceTab():tab==='record'?recordTab():tab==='visual'?visualTab():playersTab()),
    h('div',{className:'modalFoot'},
      window.FFHint('Область применения'),h('select',{className:'ffsScope',value:s.fsScope,onChange:e=>st.setState({fsScope:e.target.value,fsError:''})},...scopeOptions.map(([v,t])=>h('option',{key:v,value:v,disabled:v==='selected'&&!selCount},t))),
      s.fsError?h('span',{className:'ffsError'},s.fsError):null,
      h('div',{className:'spacer'}),
      h('button',{className:'primary',onClick:confirm},'Подтвердить'),
      h('button',{onClick:close},'Отмена')))),
    s.fsSub==='materials'?materialsSub():s.fsSub==='killfeed'?killfeedSub():s.fsSub==='camera'?cameraSub():s.fsSub==='grade'?gradeSub():s.fsSub==='env'?envSub():s.fsSub==='sky'?skySub():null);
}
const api=()=>window.ff;
window.FFFragmentSettings={open,render,hudMode,KEYS,SKIES};
})();
