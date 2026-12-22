'use strict';
const test=require('node:test'),assert=require('node:assert');
const o=require('./overlay.cjs'),c=require('./capture.cjs');
const opts={inputOverlay:true,overlayExtras:'pressed',overlayColor:'#ff0000',overlayScale:2};
test('intervals from parser rows',()=>{
  const id='76561198000000001',rows=[];
  for(let t=100;t<=164;t++)rows.push({tick:t,steamid:id,FORWARD:t>=110&&t<120,JUMP:t>=150,FIRE:false});
  rows.push({tick:115,steamid:'76561198000000002',LEFT:true});
  const iv=o.intervalsFromRows(rows,id,100,164);
  assert.deepStrictEqual(iv.W,[[10/64,20/64]]);
  assert.deepStrictEqual(iv.SPACE,[[50/64,1]]);
  assert.deepStrictEqual(iv.A,[]);
});
test('filter hides unpressed extras and validates',()=>{
  const iv={W:[[0,1]],SPACE:[],CTRL:[[1,2]]};
  const {graph,width,height}=o.buildFilter(iv,opts,3,60,'C:\\Windows\\Fonts\\arialbd.ttf');
  assert.strictEqual(width,840);assert.strictEqual(height,410);
  assert.ok(graph.includes("text='CTRL'")&&!graph.includes("text='SPACE'"));
  assert.ok(graph.includes('0xff0000@1.0')&&graph.includes("C\\:/Windows/Fonts/arialbd.ttf"));
  assert.ok(o.buildFilter(iv,{...opts,overlayExtras:'always'},3,60,'x.ttf').graph.includes("text='SPACE'"));
  assert.throws(()=>o.buildFilter(iv,{...opts,overlayColor:"red'"},3,60,'x.ttf'));
  assert.throws(()=>o.validateOverlay({...opts,overlayScale:7}));
});
test('killfeed, viewmodel, names commands',()=>{
  const id='76561198193174134';
  const cmd=c.visualCommands({...c.defaults,player:id,killfeedColorEnabled:true,killfeedStyleEnabled:true,clearChat:true,viewmodelEnabled:true,vmX:2,noflash:0.5,playerNames:{[id]:'Mr Frag'}});
  for(const x of ['mirv_deathmsg colors t 234 190 84 255','mirv_deathmsg colors background 0 0 0 102','mirv_deathmsg localPlayer default','tv_nochat 1','mirv_viewmodel set 2 1 -1 68 0','mirv_noflash 0.5','mirv_replace_name byXuid add x'+id+' "Mr Frag"'])assert.ok(cmd.includes(x),x);
  assert.ok(c.visualCommands({...c.defaults,player:id,povHud:false}).includes('mirv_deathmsg localPlayer x'+id));
  assert.ok(c.visualCommands({...c.defaults,player:id}).includes('mirv_deathmsg colors border 255 16 16 255'));
  assert.ok(c.visualCommands(c.defaults).includes('mirv_viewmodel enabled 0'));
  assert.throws(()=>c.validateCapture({...c.defaults,playerNames:{[id]:'a"; quit'}}));
  assert.throws(()=>c.validateCapture({...c.defaults,playerNames:{'123':'x'}}));
  assert.throws(()=>c.validateCapture({...c.defaults,kfBgAlpha:101}));
  assert.ok(c.captureCommands({...c.defaults,recordDepth:true}).includes('mirv_streams add depth ffdepth'));
});
