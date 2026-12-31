'use strict';
// Snapshot editable data only. Do not copy accounts, logs, thumbnails, the render
// queue, active processes or the parsed demo into the recovery file.
(function () {
  const keys = ['page','tab','selected','player','picked','clips','selectedTick','focus',
    'anView','advanced','settings','modal','editClip','clipDraft','fsTab','fsScope',
    'fsPreset','fsNaming','fsSub','fsSnap','fsSurface','fsPlayersOn','skinEditor','ioDraft'];
  const changed = (a,b) => a.demos!==b.demos || keys.some(k=>a[k]!==b[k]);
  function snapshot(state, drafts) {
    const data = Object.fromEntries(keys.map(k=>[k,state[k]]));
    if (!['demo','settings','queue'].includes(data.page)) data.page='demo';
    data.files = state.demos.map(d=>d.path);
    if (state.modal) data.creation = drafts.creation;
    if (state.skinEditor) data.skin = drafts.skin;
    return data;
  }
  if (typeof module!=='undefined') { module.exports={snapshot,changed,keys}; return; }
  const api = window.ff;
  window.FFWorkspace = function(studio) {
    let enabled=false, drafts={}, revision=0;
    function save() {
      if (!enabled || !studio.state.settings) return;
      const rev=++revision;
      api.workspaceSave(snapshot(studio.state,drafts)).then(()=>{
        if (rev===revision && studio.state.saveError) studio.setState({saveError:false});
      }).catch(()=>{
        if (rev===revision && !studio.state.saveError) studio.setState({saveError:true});
      });
    }
    return {
      draft:key=>drafts[key],
      edit(key,value) { drafts[key]=value; save(); },
      update(prev) {
        const state=studio.state;
        if (!state.modal) delete drafts.creation;
        if (!state.skinEditor) delete drafts.skin;
        if (changed(prev,state) && (state.demos.length || (!state.canResume && state.settings!==prev.settings))) save();
      },
      async open(settings, manual=false) {
        enabled=false;
        if (manual) studio.setState({busy:true});
        let result;
        try { result=await api.workspaceOpen(manual); }
        catch { result={}; studio.setState({saveError:true}); }
        const {creation,skin,...restored}=result.state || {};
        drafts={creation,skin};
        const message=result.missing?.length
          ? 'Не удалось восстановить демки. Проверь, что файлы доступны и не изменились. ' + result.missing.join(', ')
          : result.state ? 'Рабочая сессия восстановлена' : '';
        const queue=await api.queue();
        await new Promise(resolve=>studio.setState({
          settings,...restored,...queue,busy:false,message,
          canResume:!!result.available || !!(result.missing?.length && !restored.demos?.length)
        }, resolve));
        enabled=true;
        if (result.rev && !result.missing?.length)
          await api.workspaceReady(result.rev).catch(()=>studio.setState({saveError:true}));
      }
    };
  };
})();
