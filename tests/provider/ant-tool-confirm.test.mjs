import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
function load(path,require){const exports={};const source=readFileSync(new URL('../../'+path,import.meta.url),'utf8');runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,useDefineForClassFields:false}}).outputText,{exports,require,console,Error});return exports;}
function fixture(){
 const state={used:[],effects:0,coins:77,inventory:{trowel:3,compass:2},controls:[],feedback:[],flushes:0,recorded:0,result:'PLAYING',target:true};
 const snapshot=()=>({level:1,result:state.result,slots:state.slots,stacks:[],transported:0});state.slots=Array(5).fill(null);
 const apply=tool=>{if(state.used.includes(tool)||!state.target)throw Error('not available');state.effects++;state.used.push(tool);if(tool==='slot')state.slots.push(null);};
 const play={snapshot,get planningResult(){return state.result;},usedToolList:()=>state.used.slice(),freeToolCount:tool=>Number(!state.used.includes(tool)),canUseTool:tool=>state.result==='PLAYING'&&state.target&&!state.used.includes(tool)&&(tool!=='slot'||state.slots.length<6),
 canUseExtraSupply:()=>state.result==='PLAYING'&&state.target,
 unlockRewardedSlot:()=>{apply('slot');return true;},useTrowel:()=>apply('trowel'),useCompass:()=>apply('compass'),lastEventList:()=>[],lastDispatchRoundList:()=>[],suggestedStack:()=>null,selectableQueueExhausted:false,
 feedback:()=>({emptySlots:state.slots.filter(x=>x===null).length,totalSlots:state.slots.length,transportColors:[],pendingDeliveries:0,failureReason:null})};
 const context={generation:1,round:{id:'round-1'},play,destroyed:false,navigating:false,inputLocked:false,progressPopup:null,popupRoot:{},
 app:{error:null,setError(error){this.error=error;}},hudView:{hideRailBackground(){},setFeedback:v=>state.feedback.push(v)},toolBarView:{setUsed(){}},toast:{show(){}},
 dailyActivity:{flush(){state.flushes++;if(state.failFlush)throw Error('isolated save failed');},tool(){state.recorded++;if(state.failRecord)throw Error('isolated record save failed');}},
 guide:{async cancel(){if(state.guideWait)await state.guideWait;}},
 progress:{snapshot:()=>({coins:state.coins,diamonds:11,clearedLevels:[],streak:0,toolInventory:{...state.inventory},supplyTokens:0,rounds:{'round-1':{extraSupply:false}}}),availability:()=>({}),readToolSupply:()=>({inventory:{...state.inventory},extraAvailable:true})}};
 const progressHolder={};const {PlayState}=load('assets/Colony/scripts/presentation/pageStates/playState.ts',id=>id.endsWith('/hardLevelNotice')?{HardLevelNotice:class{}}:id.endsWith('/progressPresentation')?progressHolder:id.endsWith('/gameplayFeedback')?{GameplayFeedbackText:{status:()=>''}}:{});
 const page=new PlayState();page.context=context;context.StateMachine={current:page};page.board={addExtraSlot(){},applyCounts(){return new Map();}};page.playSound=async()=>{};page.runTransportLoop=async()=>{};
 class ConfirmView{}class ToolView{}
 class Control{constructor(_root,nav,viewType){this.nav=nav;this.viewType=viewType;this.isClosing=false;this.busy=false;state.controls.push(this);}async whenOpened(){this.projection=this.nav.read();if(state.openWait)await state.openWait;}async close(){this.isClosing=true;if(state.closeWait)await state.closeWait;if(state.failClose)throw Error('isolated close failed');}async forceClose(){this.nav.closing?.();await this.close();this.nav.closed();}async click(action){if(this.isClosing||this.busy)return;this.busy=true;try{return await this.nav.act(action);}finally{this.busy=false;}}}
 class ToolControl extends Control{offerCleanupRetry(){return true;}}
 const {ProgressPresentation}=load('assets/Colony/scripts/presentation/progressPresentation.ts',id=>id.endsWith('/playState')?{PlayState}:id.endsWith('/progressControl')?{ProgressControl:Control}:id.endsWith('/toolControl')?{ToolControl}:id.endsWith('/confirmView')?{ColonyConfirmView:ConfirmView}:id.endsWith('/toolView')?{ColonyToolView:ToolView}:id.endsWith('/resultPopupNav')?{swallowMkInterrupt:p=>p}:{});progressHolder.ProgressPresentation=ProgressPresentation;
 return {state,context,page,ProgressPresentation,ConfirmView,ToolControl,hold(which){state[which+'Wait']=new Promise(resolve=>state['release'+which]=()=>{state[which+'Wait']=null;resolve();});}};
}
for(const tool of ['trowel','compass'])test(`${tool}: badge opens details without consuming, using from the sheet applies exactly once`,async()=>{
 const f=fixture();await f.page.tapTool(tool,true);assert.equal(f.state.effects,0);assert.equal(f.state.controls.length,1);
 const first=f.state.controls[0];assert.ok(first instanceof f.ToolControl);
 assert.equal(first.projection.title,tool==='trowel'?'小铲子':'指南针');
 assert.equal(first.projection.tool.kind,tool);
 assert.match(first.projection.tool.description,tool==='trowel'?/外露货物/:/数字块/);
 assert.doesNotMatch(first.projection.tool.description,/库存|金币|\n/);
 assert.equal(first.projection.tool.status,'');
 assert.deepEqual(Array.from(first.projection.rows,r=>r.button),['使用']);
 await first.forceClose();assert.equal(f.state.effects,0);assert.deepEqual(f.state.inventory,{trowel:3,compass:2});assert.equal(f.state.coins,77);
 await f.page.tapTool(tool,true);const sheet=f.state.controls.at(-1);await Promise.all([sheet.click(`free-tool:${tool}`),sheet.click(`free-tool:${tool}`)]);
 assert.equal(f.state.effects,1);assert.deepEqual(f.state.used,[tool]);assert.equal(f.state.coins,77);assert.deepEqual(f.state.inventory,{trowel:3,compass:2});
});
test('rapid badge taps awaiting guide cleanup open one sheet and zero effects',async()=>{
 const f=fixture();f.hold('guide');const a=f.page.tapTool('trowel',true),b=f.page.tapTool('trowel',true);f.state.releaseguide();await Promise.all([a,b]);assert.equal(f.state.controls.length,1);assert.equal(f.state.effects,0);
});
for(const change of ['generation','round','play','page','terminal','destroyed'])test(`${change} invalidates a shown sheet without consuming`,async()=>{
 const f=fixture();await f.page.tapTool('trowel',true);const control=f.state.controls[0];
 if(change==='generation')f.context.generation++;if(change==='round')f.context.round={id:'round-2'};if(change==='play')f.context.play={...f.context.play};if(change==='page')f.context.StateMachine.current={};if(change==='terminal')f.state.result='FAIL';if(change==='destroyed')f.context.destroyed=true;
 await control.click('free-tool:trowel');assert.equal(f.state.effects,0);assert.equal(f.state.coins,77);
});
test('a target disappearing before using through the sheet is rejected and no other tool can be forged',async()=>{
 const f=fixture();await f.page.tapTool('trowel',true);const control=f.state.controls[0];await control.click('free-tool:compass');await control.click('free-tool:slot');assert.equal(f.state.effects,0);f.state.target=false;await control.click('free-tool:trowel');assert.equal(f.state.effects,0);
});
test('late close completion cannot apply to another round and a failed close never applies',async()=>{
 const f=fixture();await f.page.tapTool('trowel',true);f.hold('close');const wait=f.state.controls[0].click('free-tool:trowel');f.context.generation++;f.context.round={id:'round-2'};f.state.releaseclose();await wait;assert.equal(f.state.effects,0);assert.equal(f.context.inputLocked,true);
 const bad=fixture();await bad.page.tapTool('trowel',true);bad.state.failClose=true;await assert.rejects(bad.state.controls[0].click('free-tool:trowel'),/close failed/);assert.equal(bad.state.effects,0);
});
test('save failure before direct use leaves tools untouched; post-effect recording failure never replays the effect',async()=>{
 const f=fixture();f.state.failFlush=true;await f.page.tapTool('trowel');assert.equal(f.state.effects,0);assert.equal(f.state.controls.length,0);assert.ok(f.state.feedback.length>0);
 f.state.failFlush=false;await f.page.tapTool('trowel',true);f.state.failRecord=true;const control=f.state.controls[0];await assert.rejects(control.click('free-tool:trowel'),/record save failed/);await control.click('free-tool:trowel');assert.equal(f.state.effects,1);assert.deepEqual(f.state.used,['trowel']);
});
test('used-tool acquisition keeps the original tool popup',async()=>{
 const used=fixture();used.state.used.push('trowel');used.state.inventory.trowel=0;await used.page.tapTool('trowel');
 const offer=used.state.controls[0];assert.ok(offer instanceof used.ToolControl);assert.equal(used.state.effects,0);
 assert.equal(offer.projection.tool.kind,'trowel');
 assert.deepEqual(Array.from(offer.projection.rows,r=>r.action),['stored-supply:trowel','ad-supply:trowel','diamond-supply:trowel']);
 assert.match(offer.projection.rows[0].detail,/持有 0/);assert.equal(offer.projection.rows[0].enabled,false);
});

for (const outcome of ['completed', 'cancelled', 'unavailable', 'stale-owner']) test(`rewarded slot: ${outcome} never uses the former free command`, async()=>{
 const f=fixture();f.state.slots.push(null);
 let ads=0;f.context.ads={hasPendingReward:()=>false,available:id=>id==='slot'&&outcome!=='unavailable',async request(id,complete){
  assert.equal(id,'slot');ads++;
  if(outcome==='stale-owner')f.context.generation++;
  if(outcome==='completed'||outcome==='stale-owner')complete();
  return outcome==='stale-owner'?'completed':outcome;
 }};
 await f.page.tapRewardedSlot();const offer=f.state.controls[0];
 assert.equal(offer.projection.tool.kind,'slot');
 assert.match(offer.projection.tool.description,/看完视频/);
 assert.equal(offer.projection.tool.status,outcome==='unavailable'?'广告暂不可用':'');
 assert.deepEqual(Array.from(offer.projection.rows,r=>r.action),['unlock-ad-slot']);
 assert.equal(offer.projection.rows[0].enabled,outcome!=='unavailable');
 await offer.click('confirm-free-tool:slot');assert.equal(f.state.effects,0);
 if(outcome!=='unavailable')await Promise.all([offer.click('unlock-ad-slot'),offer.click('unlock-ad-slot')]);
 assert.equal(ads,outcome==='unavailable'?0:1);
 assert.equal(f.state.slots.length,outcome==='completed'?7:6);
 assert.equal(f.state.recorded,0);assert.equal(f.state.coins,77);
 if(outcome==='completed'){await f.page.tapRewardedSlot();assert.equal(f.state.controls.length,1);}
});

test('shovel projects its count before the animation and restarts idle transport after a real clear',async()=>{
 const f=fixture(), order=[];let finish;
 f.context.play.lastEventList=()=>[{phase:'INTERACT',cellId:'edge'}];
 f.page.board.clearCell=id=>{order.push('clear:'+id);return new Promise(ok=>{finish=ok;});};
 f.page.board.applyCounts=()=>{order.push('counts');return new Map();};f.page.runTransportLoop=async()=>{order.push('dispatch');};
 const use=f.page.usePowerUp('trowel');assert.deepEqual(order,['clear:edge','counts']);
 finish();await use;assert.deepEqual(order,['clear:edge','counts','dispatch']);
});

test('an icon with a free use applies immediately; a rapid double tap does not also spend stock',async()=>{
 const f=fixture();await Promise.all([f.page.tapTool('trowel'),f.page.tapTool('trowel')]);
 assert.equal(f.state.effects,1);assert.equal(f.state.controls.length,0);assert.equal(f.state.inventory.trowel,3);
});

test('zero-count trial tools open the same sheet, with an unavailable stock action when empty',async()=>{
 for (const tool of ['swap','recall','clip','lamp','rake','tray']) {
  const f=fixture();f.state.used.push(tool);
  for(const details of [false,true]) {
   await f.page.tapTool(tool,details);const offer=f.state.controls.at(-1);
   assert.ok(offer instanceof f.ToolControl);assert.equal(offer.projection.tool.kind,tool);
   assert.match(offer.projection.tool.status,/本局免费次数已用完/);
   assert.equal(offer.projection.rows[0]?.button,'库存使用');assert.equal(offer.projection.rows[0]?.enabled,false);
   await offer.forceClose();assert.equal(f.context.progressPopup,null);assert.equal(f.state.effects,0);
  }
 }
});

test('pending ad reward stops the badge and the shortcut from opening unrelated tools',async()=>{
 const f=fixture();f.context.ads={hasPendingReward:()=>true,pendingRequestKey:()=> 'trowel'};
 await f.page.tapTool('compass',true);await f.page.tapTool('compass');assert.equal(f.state.controls.length,0);
 await f.page.tapTool('trowel');assert.equal(f.state.controls.length,1);assert.equal(f.state.effects,0);
});
