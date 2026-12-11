import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve, reject; const promise = new Promise((yes,no) => { resolve=yes; reject=no; }); return {promise,resolve,reject}; };
const framework = 'extensions/MKFramework/assets/MKFramework/Framework/';
const popup = name => `assets/Colony/popups/${name}/script/${name}`;

// Actual View/Control/Provider source runs here. cc, assets, prefab creation and business IO
// are controlled doubles; real Creator destruction is verified separately in Preview.
function fixture() {
  const errors = [], assets = [], flights = [], animations = [], papers = [], coinNodes = [];
  class IconFlight {
    owned = [];
    fly(...args) { const land = deferred(); const flight = { args, land }; this.owned.push(flight); flights.push(flight); return { finished: land.promise }; }
    dispose() { for (const flight of this.owned) flight.land.resolve('cancelled'); }
  }
  class Events {
    handlers = new Map();
    on(key, fn, owner) { const list=this.handlers.get(key)??[]; list.push({fn,owner}); this.handlers.set(key,list); }
    off(key, fn, owner) { if (!fn) this.handlers.delete(key); else this.handlers.set(key,(this.handlers.get(key)??[]).filter(h=>h.fn!==fn||h.owner!==owner)); }
    targetOff(owner) { for (const [key,list] of this.handlers) this.handlers.set(key,list.filter(h=>h.owner!==owner)); }
    emit(key,...args) { return Promise.all((this.handlers.get(key)??[]).map(h=>h.fn.call(h.owner,...args))); }
    owned(owner) { return [...this.handlers.values()].flat().filter(h=>h.owner===owner).length; }
  }
  class Component { isValid=true; node=null; }
  class Label extends Component { static HorizontalAlign={CENTER:0}; static VerticalAlign={CENTER:0}; static Overflow={SHRINK:0}; string=''; }
  class Sprite extends Component { static SizeMode={CUSTOM:0}; spriteFrame=null; }
  class SpriteFrame { constructor(name){this.name=name;} addRef(){} }
  class Rect { constructor(x,y,width,height){Object.assign(this,{x,y,width,height});} }
  class Size { constructor(width,height){Object.assign(this,{width,height});} }
  class Graphics extends Component {
    static LineCap={ROUND:0}; static LineJoin={ROUND:0};
    fills=0; paths=[]; strokes=[]; current=[];
    clear() {this.fills=0;this.paths=[];this.strokes=[];this.current=[];} roundRect() {} rect() {} circle() {} arc() {}
    fill() {this.fills++;this.paths.push(this.current);this.current=[];}
    moveTo(x,y) {this.current=[[x,y]];} lineTo(x,y) {this.current.push([x,y]);} stroke() {this.strokes.push(this.current);this.current=[];} close() {}
  }
  class Button extends Component { static EventType={CLICK:'click'}; static Transition={NONE:0,SCALE:3}; interactable=true; }
  class Toggle extends Button {
    static EventType={...Button.EventType,TOGGLE:'toggle'};
    isChecked=true;
    setIsCheckedWithoutNotify(value) { this.isChecked=value; }
    tap() { this.isChecked=!this.isChecked; return this.node.emit(Toggle.EventType.TOGGLE); }
  }
  class UITransform extends Component { setContentSize(width, height) { this.width = width; this.height = height; } setAnchorPoint(x,y) { this.anchorX=x; this.anchorY=y; } convertToWorldSpaceAR(point) { return point; } convertToNodeSpaceAR(point, out) { return out ? Object.assign(out, point) : point; } }
  class Widget extends Component { updateAlignment() {} }
  class Vec3 { constructor(x=1,y=1,z=1){Object.assign(this,{x,y,z});} clone(){return new Vec3(this.x,this.y,this.z);} }
  class Color { constructor(...args) { this.args=args; } }
  class Node extends Events {
    static EventType={TOUCH_START:'start',TOUCH_MOVE:'move',TOUCH_END:'end',TOUCH_CANCEL:'cancel'};
    isValid=true; active=true; owner=null; children=[]; components=new Map(); position=new Vec3(0,0,0); scale=new Vec3(); angle=0;
    get parent(){return this.owner;} set parent(owner){this.owner=owner;if(owner&&!owner.children.includes(this))owner.children.push(this);}
    constructor(name='root') { super(); this.name=name; if(name==='ReceiptFlyingCoin')coinNodes.push(this); }
    get worldPosition() { return this.position; }
    get activeInHierarchy() { return this.active && (!this.parent || this.parent.activeInHierarchy); }
    getChildByName(name) { let child=this.children.find(n=>n.name===name); if(!child){ child=new Node(name); child.parent=this; } return child; }
    getComponent(Key) { if(!this.components.has(Key)){ const c=new Key(); c.node=this; this.components.set(Key,c); } return this.components.get(Key); }
    addComponent(Key) { const c=this.getComponent(Key); if(Key===Graphics&&this.name==='VictoryConfetti')papers.push(c); return c; }
    getComponentInChildren(Key) { return this.getChildByName('Text').getComponent(Key); }
    removeFromParent() { if (this.parent) { this.parent.children.splice(this.getSiblingIndex(),1); this.owner=null; } }
    setContentSize() {} setSiblingIndex(index) {if(this.parent){const children=this.parent.children;children.splice(this.getSiblingIndex(),1);children.splice(index,0,this);}} getSiblingIndex() { return this.parent?.children.indexOf(this)??0; } setRotationFromEuler() {}
    setPosition(x,y,z) { this.position=typeof x==='number'?new Vec3(x,y,z):x.clone(); }
    setScale(x,y,z) { this.scale=typeof x==='number'?new Vec3(x,y,z):x.clone(); }
    destroy() { this.isValid=false; this.handlers.clear(); for(const child of this.children)child.destroy(); for(const c of this.components.values()){ c.isValid=false; c.node=null; } }
  }
  class View extends Component {
    event=new Events(); available=true;
    get valid() { return this.available; }
    isAvailable() { return this.available; }
    refreshReward() { this.refreshes=(this.refreshes??0)+1; }
    render() { this.renders=(this.renders??0)+1; }
  }
  class Model { static async new(){return new this();} close(){Object.freeze(this);} }
  class Base { static instance(){return new this();} }
  class Vec2 { constructor(x=0,y=0){Object.assign(this,{x,y});} }
  class ScrollView extends Component { offset=new Vec2(); scrollToOffset(offset){this.offset=offset;} getScrollOffset(){return this.offset;} }
  class Mask extends Component { static Type={GRAPHICS_RECT:0}; }
  const game=new Events();
  const cc={Component,Node,Button,Toggle,Label,Sprite,Graphics,Vec2,ScrollView,Mask,BlockInputEvents:class extends Component {},UIOpacity:class extends Component {},SpriteFrame,Rect,Size,EditBox:class {},Layout:class {},UITransform,Widget,Color,Vec3,game,Game:{EVENT_HIDE:'hide'},
    _decorator:{ccclass:()=>Class=>Class,property:(_target,key)=>key === undefined ? () => {} : undefined}, Tween:{stopAllByTarget(target){animations.filter(a=>a.target===target).forEach(a=>a.stop());}},
    tween:target=>({target,steps:[],union(){return this;},repeatForever(){this.repeats=true;return this;},to(seconds,values,options){this.steps.push({seconds,values,options});return this;},
      call(callback){this.callback=callback;return this;},start(){animations.push(this);return this;},stop(){this.stopped=true;},
      sample(t){if(!this.stopped){target.t=t;this.steps[0].options.onUpdate();}},
      step(i){if(!this.stopped){const step=this.steps[i];Object.assign(target,step.values);step.options?.onUpdate?.();}},
      finish(){if(!this.stopped){this.step(this.steps.length-1);this.callback?.();}}}),
    view:{getVisibleSize:()=>({width:750,height:1667}),getVisibleOrigin:()=>({x:0,y:0}),on(){},off(){} },
    sys:{getSafeAreaRect:()=>({x:0,y:0,width:750,height:1667})},
    js:{getSuper:Class=>{const parent=Object.getPrototypeOf(Class);return parent?.prototype?parent:null;}}};
  const ui={async open(Class,{init}){const view=new Class();view.node=new Node();view._model=init;return view;},
    async close(view){view.available=false;view.event=null;view.node=null;}};
  const mocks={cc, MKInstanceBase:{default:Base},MKLogger:{mkLog:{error:e=>errors.push(e)}},MKMonitor:{default:{clear(){}}},MKUIManage:{default:ui},
    popupMotion:{showAntModal(){},hideAntModal:async()=>{}},VScrollView:{VirtualScrollView:class {}},colonyUtil:{ColonyUtil:{applyUiLayer(){},delay:async()=>{}}},iconFlight:{IconFlight},
    progressModel:{ProgressModel:Model},toolModel:{ToolModel:Model},resultSuccessModel:{ResultSuccessModel:Model},resultFailModel:{ResultFailModel:Model},
    progressView:{ColonyProgressView:View},toolView:{ColonyToolView:View},resultSuccessView:{ColonyResultSuccessView:class extends View { async waitForReveal(){} }},resultFailView:{ColonyResultFailView:View}};
  const cache=new Map(); let mk;
  const config=load('assets/Colony/scripts/application/antParameters.ts');
  config.installAntParameters(config.parseAntParameters(JSON.parse(readFileSync(resolve(root,'assets/Colony/config/game-parameters.json'),'utf8'))));
  function load(relative) {
    const file=resolve(root,relative);
    if(cache.has(file))return cache.get(file).exports;
    const module={exports:{}};cache.set(file,module);
    const source=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true,useDefineForClassFields:false}}).outputText;
    const require=name=>{
      if(name==='mk')return {__esModule:true,default:mk};
      const mock=mocks[name]??mocks[name.split('/').at(-1)];if(mock)return {__esModule:true,...mock};
      return load(resolve(dirname(file),name+'.ts'));
    };
    vm.runInNewContext(source,{module,exports:module.exports,require,setTimeout,clearTimeout,console:{error:(...e)=>errors.push(e)},Promise,Set,Map},{filename:file});
    return module.exports;
  }
  const Control=load(framework+'Module/MVC/MVCControlBase.ts').default;
  const tool=load(framework+'@Private/Tool/MKToolFunc.ts').default;
  mk={MVCViewBase:View,StaticViewBase:View,MVCModelBase:Model,MVCControlBase:Control,uiManage:ui,
    asset:{get(){const pending=deferred();assets.push(pending);return pending.promise;}}};
  function view(kind) {
    const Class=load(popup(kind)+'View.ts')[`Colony${kind[0].toUpperCase()+kind.slice(1)}View`];
    const view=new Class();view.node=new Node();
    if(kind.startsWith('result')) {
      view.titleLabel=view.node.getChildByName('Title').getComponent(Label);
      view.detailLabel=view.node.getChildByName('Detail').getComponent(Label);
      view.primaryLabel=view.node.getChildByName('PrimaryLabel').getComponent(Label);
      view.primaryButton=view.node.getChildByName('Primary').getComponent(Button);
      view.homeButton=view.node.getChildByName('Home').getComponent(Button);
      view.init({level:1,transported:2,hasNextLevel:true,route:'next',daily:false,adAvailable:true,rewardText:'saved'});
    }
    return view;
  }
  return {load,view,Control,tool,View,Model,Node,Button,Toggle,Label,Sprite,Graphics,Events,ui,assets,flights,animations,errors,papers,coinNodes,game,UITransform,UIOpacity:cc.UIOpacity,Vec3};
}

test('actual MK parent-first Settings destruction survives synchronous Cocos field destruction before the child resumes',async()=>{
  const f=fixture(),Class=f.load('assets/Colony/popups/settings/script/settingsView.ts').ColonySettingsView;
  const view=new Class();view.node=new f.Node();view.viewRoot=view.node;
  const button=new f.Node();button.getComponent(f.Button);
  view.bind(button,true,()=>assert.fail('destroyed button must not act'));
  assert.equal(button.owned(view),3);
  f.tool.runParentFunc(view,'onDestroy',true);
  const destroyed=view.onDestroy();
  // Component destruction is synchronous; MK's awaited parent hook resumes later.
  assert.equal(button.owned(view),0);
  view.boundNodes=null;view.viewRoot=null;view.profileEditNode=null;view.node=null;
  await destroyed;
  assert.equal(f.errors.length,0);
  await button.emit('click');
});

test('actual popup late cleanup accepts destructed fields and retains one binding set after reopen',async()=>{
  const f=fixture(),Base=f.load('assets/Colony/popups/progress/script/popupView.ts').ColonyPopupView;
  const button=new f.Node();button.getComponent(f.Button);let actions=0;
  class Popup extends Base { render(){this.bind(button,true,()=>actions++);} }
  const view=new Popup();view.node=new f.Node();
  view.open();view.close();view.open();view.open();
  assert.equal(button.owned(view),3);await button.emit('click');assert.equal(actions,1);
  view.close();assert.equal(button.owned(view),0);
  for(const missing of [null,undefined]) {
    view.boundNodes=missing;assert.doesNotThrow(()=>view.onDisable());assert.doesNotThrow(()=>view.onDestroy());
  }
  assert.equal(f.errors.length,0);
});

test('native popup switch rolls back unaccepted input, ignores scroll gestures and cleans up on close',async()=>{
  const f=fixture(),Base=f.load('assets/Colony/popups/progress/script/popupView.ts').ColonyPopupView;
  const node=new f.Node(),toggle=node.addComponent(f.Toggle);let actions=0,checked=false;
  class Popup extends Base { render(){this.bindToggle(toggle,checked,true,()=>actions++);} }
  const view=new Popup();view.node=new f.Node();node.parent=view.node;view.open();
  assert.equal(toggle.isChecked,false);assert.equal(actions,0);
  const start=f.Node.EventType.TOUCH_START,move=f.Node.EventType.TOUCH_MOVE;
  await node.emit(start);await node.emit(move,{getStartLocation:()=>({x:0,y:0}),getLocation:()=>({x:0,y:27})});
  await toggle.tap();assert.equal(actions,0);assert.equal(toggle.isChecked,false);
  await node.emit(start);await toggle.tap();assert.equal(actions,1);assert.equal(toggle.isChecked,false);
  checked=true;view.render();assert.equal(toggle.isChecked,true);assert.equal(actions,1);
  assert.equal(node.owned(view),3);view.close();assert.equal(node.owned(view),0);
  await toggle.tap();assert.equal(actions,1);
});

for(const kind of ['resultSuccess','resultFail']) {
  test(`actual ${kind} owns every button emitter and survives child-first destruction, partial init and repeated close`, async()=>{
    const f=fixture(), view=f.view(kind);view.open();
    const nodes=[...view.boundNodes];assert.equal(nodes.length,kind==='resultSuccess'?3:2);
    assert(nodes.every(n=>n.owned(view)===1));
    view.primaryButton.node=null;view.homeButton.node=null;
    view.close();view.close();view.onDestroy();
    assert(nodes.every(n=>n.owned(view)===0));assert.equal(view.isAvailable(),false);
    const partial=f.view(kind);partial.primaryButton=null;partial.homeButton=null;partial.onDestroy();partial.onDestroy();
    const dead=f.view(kind);dead.open();const children=[...dead.boundNodes];children.forEach(n=>n.destroy());
    f.tool.runParentFunc(dead,'onDestroy');await dead.onDestroy();assert.equal(f.errors.length,0);
    assert(children.every(n=>n.owned(dead)===0));
    const reused=f.view(kind);reused.open();reused.onDisable();reused.open();
    assert([...reused.boundNodes].every(n=>n.owned(reused)===1));reused.close();
  });
}

test('success receipts share a full-width action row with a text-only next button and fixed right button', async () => {
  const f=fixture(), view=f.view('resultSuccess');
  Object.assign(view._model,{level:1,transported:165,coins:40,rewardText:'',adAvailable:false,activityExpired:false});
  view.open();
  const panel=view.node.getChildByName('ResultPanel'), primary=view.primaryButton.node;
  const strokes=()=>primary.getChildByName('TicketInk').getComponent(f.Graphics).strokes;
  const button=label=>{
    assert.equal(view.primaryLabel.node.active,Boolean(label));
    assert.equal(view.primaryLabel.string,label);
    if (label) {
      assert.deepEqual([view.primaryLabel.node.position.x,view.primaryLabel.node.position.y],[0,0]);
      assert.deepEqual(strokes(),[],'text actions have no arrow or glyph');
    }
    assert.ok(!panel.children.some(n=>n.name==='StageCaption'));
    assert.equal(view.homeButton.node.active,true);
  };
  const collection=panel.getChildByName('Collection');
  const icon=collection.getChildByName('Icon'), progress=collection.getChildByName('Progress');
  const pill=()=>collection.getChildByName('ProgressPill');
  const ad=()=>panel.getChildByName('RewardAd').getChildByName('Text').getComponent(f.Label).string;
  const side=view.homeButton.node;
  const geometry=node=>[node.position.x,node.position.y,node.getComponent(f.UITransform).width,node.getComponent(f.UITransform).height];
  const standardGeometry=()=>{
    assert.deepEqual(geometry(primary),[-57,-200,364,90]);
    assert.deepEqual(geometry(side),[190,-200,98,90]);
    assert.equal(side.position.x-49-(primary.position.x+182),16);
  };
  button('下一关'); standardGeometry();
  assert.equal(view.titleLabel.node.active,false);
  assert.equal(panel.getComponent(f.UITransform).height,540);
  assert.equal(panel.getChildByName('DeliveredNumber').position.y,-84);
  assert.equal(panel.getChildByName('CoinNumber').getComponent(f.Label).string,'+40');
  assert.equal(panel.getChildByName('DeliveredNumber').getComponent(f.Label).string,'165');
  assert.equal(view.detailLabel.node.active,false);
  Object.assign(view._model,{coins:0,daily:true,hasNextLevel:false,route:'replay'});
  view.open(); button(''); standardGeometry();
  assert.equal(view.titleLabel.node.active,false);
  assert.equal(panel.getChildByName('CoinNumber').active,false);
  assert.ok(strokes().length>0,'daily keeps the retry glyph');
  Object.assign(view._model,{level:2,daily:false,hasNextLevel:true,route:'next',adAvailable:true,adPending:false,
    collection:{iconPath:'stall',milestone:'open',collected:2,total:12}});
  view.open(); button('下一关');
  assert.equal(icon.getComponent(f.UITransform).width,177);
  assert.deepEqual([progress.position.x,progress.position.y,pill().position.x,pill().position.y],[15,-141,0,-141]);
  assert.equal(panel.getComponent(f.UITransform).height,660);
  assert.equal(progress.getComponent(f.Label).string,'2/12');
  assert.equal(ad(),'+40');
  Object.assign(view._model,{adPending:true,rewardText:'奖励待保存，请重试领取，无需再看视频'});
  view.refreshReward();
  assert.equal(ad(),'重试领取');
  assert.match(view.detailLabel.string,/无需再看视频/);
  assert.ok(view.detailLabel.node.position.y - 20 > -330, 'pending notice stays inside the panel');
  const adNode=panel.getChildByName('RewardAd');
  assert.ok(view.detailLabel.node.position.y + 20 < adNode.position.y - 30, 'notice stays underneath the ad button');
  assert.equal(view.adClaimOrigin().x,adNode.getChildByName('ClaimCoin').position.x);
  Object.assign(view._model,{level:13,route:'next',adAvailable:false,adPending:false,rewardText:'',
    collection:{iconPath:'stall',earned:false,count:1,collected:1,total:12}});
  const requests=f.assets.length;
  view.open(); button('下一关'); standardGeometry();
  assert.equal(f.assets.length,requests+1,'restore the original replay item drawing');
  f.assets.at(-1).resolve({name:'stall',rect:{width:256,height:240}});
  await tick();
  assert.equal(icon.getComponent(f.Sprite).spriteFrame.name,'stall');
  assert.equal(collection.getChildByName('Name').active,false);
  assert.equal(progress.getComponent(f.Label).string,'1/12');
  assert.deepEqual([progress.position.x,progress.position.y,pill().position.x,pill().position.y],[15,-141,0,-141]);
  Object.assign(view._model,{route:'replay',activityTitle:'周末三单',activityExpired:false,preview:false,collection:undefined,coins:25});
  view.open(); button('回活动'); standardGeometry();
  assert.equal(collection.active,false,'an order does not invent a mainline collectible');
  assert.equal(panel.getChildByName('CoinNumber').getComponent(f.Label).string,'+25');
  assert.equal(view.titleLabel.node.active,false);
  Object.assign(view._model,{preview:true,coins:0});
  view.open(); button('回活动'); standardGeometry();
  assert.equal(panel.getComponent(f.UITransform).height,540,'preview alone uses the normal paper size');
  assert.equal(view.titleLabel.string,'预览 · 不结算');
  assert.equal(view.detailLabel.node.active,false);
  assert.equal(panel.getChildByName('CoinNumber').active,false);
  Object.assign(view._model,{activityExpired:true,preview:false});
  view.open(); button('回活动'); standardGeometry();
  assert.equal(view.titleLabel.string,'活动已结束');
  Object.assign(view._model,{preview:true});
  view.open();
  assert.equal(view.titleLabel.string,'活动已结束');
  assert.equal(view.detailLabel.string,'预览 · 不结算');
  assert.ok(view.detailLabel.node.position.y - 20 > -295, 'a second status stays inside the panel');
  Object.assign(view._model,{activityExpired:false,activityTitle:undefined,preview:false,route:'stall'});
  view.open(); button(''); standardGeometry();
  assert.equal(view.titleLabel.node.active,false);
  view.close();
});

async function checkSuccessDeparture() {
  const f=fixture(), view=f.view('resultSuccess');
  Object.assign(view._model,{coins:40,collection:{iconPath:'mango',count:1,target:2,collected:1,total:12}});
  const canvas=new f.Node('Canvas');view.node.parent=canvas;
  view.open();const wallet=new f.Node('WalletCoinIcon').getComponent(f.Sprite);wallet.node.parent=canvas;wallet.spriteFrame={name:'coin'};
  let walletHeld=true, done=false;const cues=[];
  const coinAudio=[];
  const coinFlight={target:()=>wallet,layer:()=>canvas,release:()=>{walletHeld=false;},startSound:()=>{coinAudio.push('start');return ()=>coinAudio.push('stop');}};view.setCoinFlight(coinFlight);
  const task=view.playDeparture(true,coinFlight,phase=>cues.push(phase)).then(()=>{done=true;});
  assert.equal(view.primaryButton.interactable,false);assert.equal(view.homeButton.interactable,false);assert.equal(f.flights.length,0);
  const mango={name:'mango',rect:{width:205,height:240}};f.assets[0].resolve(mango);await tick();assert.equal(f.flights.length,0);
  const celebration=f.animations.at(-1);celebration.sample(.61);await tick();
  assert.deepEqual(f.flights.map(f=>[f.args[1].name,f.args[2].name,f.args[3]]),[['Home','mango',1]]);
  assert.equal(walletHeld,true);assert.equal(done,false);assert.deepEqual(cues,[]);
  const size=f.flights[0].args[6].size;
  assert.equal(size.height,158);
  assert.ok(Math.abs(size.width/size.height-205/240)<1e-9);
  assert.equal(f.flights[0].args[6].windup.durationMs,203);
  assert.equal(f.flights[0].args[4],630);
  f.flights[0].args[6].onWindupStart();f.flights[0].args[6].onTravelStart();
  f.flights[0].land.resolve('completed');await tick();
  assert.deepEqual(cues,['lift','flight','catch']);assert.equal(walletHeld,true);assert.equal(done,false);
  const pulse=f.animations.at(-1); assert.equal(pulse.target,view.homeButton.node.getChildByName('TicketInk'));
  pulse.step(0);assert.ok(pulse.target.scale.x>1&&pulse.target.scale.y<1);
  pulse.step(1);assert.ok(pulse.target.scale.y>1);
  pulse.finish();await tick();assert.equal(pulse.target.scale.x,1);assert.equal(f.flights.length,1);assert.equal(walletHeld,true);
  celebration.finish();await tick();assert.equal(f.coinNodes.length,8);
  const shower=f.animations.at(-1);
  const visible=()=>f.coinNodes.filter(n=>n.active);
  assert.equal(visible().length,1);assert.equal(done,false);
  const totals=view.node.getChildByName('ResultPanel').getChildByName('DeliveredNumber');
  assert.deepEqual(visible()[0].position,new f.Vec3(75,totals.position.y,0),'receipt coins leave from the icon on the relocated totals row');
  const overlay=canvas.children.at(-1);
  assert.equal(overlay.name,'ReceiptCoinOverlay');assert.equal(visible()[0].parent,overlay);
  const laterUI=new f.Node('LaterUI');laterUI.parent=canvas;
  shower.sample(.10);assert.equal(canvas.children.at(-1),overlay);
  assert.equal(visible().length,8);assert.ok(visible()[7].position.x-visible()[0].position.x>150);
  shower.sample(.64);assert.deepEqual(coinAudio,[]);
  for (let i=0; i<8; i++) {
    const impact=.660+.074*i;
    shower.sample(impact);
    assert.equal(visible().length,7-i);assert.ok(wallet.node.scale.x>1.2,'each individual landing enlarges the original wallet coin');
    assert.equal(walletHeld,i<7,'the real amount is shown only when the last coin lands');
    shower.sample(impact+.063);assert.ok(wallet.node.scale.x<1.01,'the pulse nearly settles before the next coin');
    assert.equal(done,false);
  }
  shower.finish();await task;assert.deepEqual(coinAudio,['start','stop']);assert.equal(visible().length,0);
  assert.deepEqual(wallet.node.scale,new f.Vec3());assert.equal(walletHeld,false);assert.equal(done,true);
  view.open();walletHeld=true;view.setCoinFlight(coinFlight);
  const interrupted=view.playDeparture(true,coinFlight,phase=>cues.push(phase));
  f.assets.at(-1).resolve(mango);await tick();f.animations.at(-1).sample(.61);await tick();
  f.flights.at(-1).args[6].onWindupStart();view.close();await interrupted;
  f.flights.at(-1).args[6].onTravelStart();assert.equal(f.flights.length,2);
  assert.deepEqual(cues,['lift','flight','catch','lift']);assert.equal(walletHeld,false);assert.equal(view.isAvailable(),false);
  view.open();const duringPulse=view.playDeparture(true,undefined,phase=>cues.push(phase));
  f.assets.at(-1).resolve(mango);await tick();f.animations.at(-1).sample(.61);await tick();
  f.flights.at(-1).args[6].onWindupStart();f.flights.at(-1).land.resolve('completed');await tick();
  const pulse2=f.animations.at(-1);pulse2.step(0);view.close();await duringPulse;
  assert.deepEqual(cues,['lift','flight','catch','lift','lift','catch']);assert.equal(pulse2.stopped,true);assert.equal(pulse2.target.scale.x,1);
}
test('success departure waits for the catch, then each coin pulses the wallet icon before navigation', checkSuccessDeparture);

test('coin shower is tied to actual arrival; cancellation, hide, and a skipped frame cannot leak sound', async()=>{
  const f=fixture(),{ResultCoinFlight,receiptCoinCount}=f.load(popup('resultSuccess').replace(/resultSuccess$/, 'resultCoinFlight.ts'));
  assert.deepEqual([0,3,40,150].map(receiptCoinCount),[0,3,8,16]);
  const root=new f.Node(),wallet=new f.Node();wallet.setPosition(4,300,0);
  const coins=new ResultCoinFlight(), events=[];
  const play=()=>coins.play(root,new f.Vec3(0,0,0),wallet,40,()=>true,()=>{events.push('start');return ()=>events.push('stop');});
  wallet.setScale(.86,.93,1);const rest=wallet.scale.clone();
  const cancelled=play();let motion=f.animations.at(-1);motion.sample(.67);assert.ok(wallet.scale.x>rest.x);
  coins.dispose();motion.finish();
  assert.equal(await cancelled,false);assert.deepEqual(wallet.scale,rest);assert.deepEqual(events,['start','stop']);
  const hidden=play();motion=f.animations.at(-1);motion.sample(.67);await f.game.emit('hide');
  assert.deepEqual(wallet.scale,rest);assert.deepEqual(events,['start','stop','start','stop']);
  motion.sample(.76);assert.deepEqual(wallet.scale,rest);motion.finish();assert.equal(await hidden,true);
  const skipped=play();f.animations.at(-1).finish();assert.equal(await skipped,true);
  assert.deepEqual(events,['start','stop','start','stop']);
  assert.ok(f.coinNodes.every(n=>!n.isValid));assert.equal(f.game.handlers.get('hide').length,0);
});

test('queued receipts keep each captured anchor for quick taps and release remaining holds on hide', async()=>{
  const f=fixture(),{QueuedReceiptCoinFlight}=f.load(popup('resultSuccess').replace(/resultSuccess$/, 'resultCoinFlight.ts'));
  const root=new f.Node(),wallet=new f.Node(),landings=[],sounds=[];
  root.setPosition(12,10,0);wallet.setPosition(-80,300,0);
  const rest=wallet.scale.clone();
  const flight=new QueuedReceiptCoinFlight(root,wallet,()=>true,()=>{sounds.push('start');return ()=>sounds.push('stop');});
  const anchor=new f.Vec3(31,-40,0);
  flight.enqueue(30,anchor,()=>landings.push(1));
  flight.enqueue(30,undefined,()=>landings.push(2));
  flight.enqueue(30,new f.Vec3(50,-20,0),()=>landings.push(3));
  assert.equal(f.animations.length,1);
  assert.equal(f.coinNodes.length,6); assert.deepEqual(f.coinNodes[0].position,anchor);
  f.animations[0].sample(.67);assert.deepEqual(landings,[]);assert.ok(wallet.scale.x>rest.x);
  f.animations[0].finish();await tick();assert.deepEqual(landings,[1]);
  assert.equal(f.animations.length,2);
  assert.equal(f.coinNodes.filter(node=>node.isValid).length,6);
  assert.deepEqual(f.coinNodes[6].position,root.position,'missing anchor falls back to canvas center');
  f.animations[1].sample(.67);f.animations[1].finish();await tick();assert.deepEqual(landings,[1,2]);
  assert.deepEqual(f.coinNodes[12].position,new f.Vec3(50,-20,0));
  f.animations[2].sample(.67);await f.game.emit('hide');await tick();
  assert.deepEqual(landings,[1,2,3]);assert.deepEqual(sounds,['start','stop','start','stop','start','stop']);
  assert.deepEqual(wallet.scale,rest);assert.ok(f.coinNodes.every(node=>!node.isValid));
  assert.equal(f.game.handlers.get('hide').length,0);
  flight.dispose(); assert.deepEqual(landings,[1,2,3]);
});

test('receipt pops the item first, stamps once on contact, and removes falling paper on close', async()=>{
  const f=fixture(), view=f.view('resultSuccess');let stamps=0;
  view.init({...view._model,collection:{iconPath:'flowerpot'},onVictoryStamp:()=>stamps++});
  view.open();const panel=view.node.getChildByName('ResultPanel'), seal=panel.getChildByName('ResultBadge'), icon=panel.getChildByName('Collection').getChildByName('Icon');
  assert.equal(seal.active,false);
  const stars=f.animations.at(-1);
  assert.equal(stars.repeats,true);assert.equal(stars.steps[0].seconds,3.8);
  f.assets[0].resolve({name:'flowerpot',rect:{width:180,height:220}});await tick();const motion=f.animations.at(-1);
  const check = seal.getChildByName('CheckMark'), checkX = check.position.x;
  assert.ok(motion.steps[0].seconds > 2.324);
  assert.equal(icon.scale.x,.2);motion.sample(.17);assert.ok(icon.scale.x>1);assert.ok(icon.position.y>0);assert.equal(seal.active,false);
  motion.sample(.39);assert.equal(seal.active,true);assert.ok(seal.position.y>139);assert.equal(stamps,0);assert.equal(f.papers.length,0);
  motion.sample(.45);assert.equal(stamps,1);assert.equal(f.papers.length,0);
  motion.sample(.47);assert.ok(check.position.x>checkX+2);assert.ok(check.angle>1);assert.equal(seal.angle,0);
  assert.equal(f.papers.length,1);assert.ok(f.papers[0].fills>=8,'paper draws on the actual shiver sample');
  motion.sample(.50);assert.ok(check.position.x<checkX,'check rebounds the other way');
  motion.sample(.76);assert.equal(stamps,1);assert.ok(f.papers[0].fills>10);assert.equal(icon.scale.x,1);assert.equal(seal.scale.x,1);
  assert.equal(check.position.x,checkX);assert.equal(check.angle,0);
  const art=f.papers[0];
  motion.sample(.65);const first=art.paths[0];
  motion.sample(.74);const moved=art.paths[0];
  assert.equal(first.length,6,'the ribbon includes a bending midpoint on both sides');
  assert.ok(moved[0][1]<first[0][1]);
  const angle=points=>Math.atan2(points[1][1]-points[0][1],points[1][0]-points[0][0]);
  assert.ok(Math.abs(angle(moved)-angle(first))>.06,'the individual paper rotates, not just translates');
  const visible=()=>art.paths.filter(points=>points[0][1]>-833&&points[0][1]<833).length;
  for(let t=.48;t<2.13;t+=.011){motion.sample(t);assert.ok(visible()>=30&&visible()<=56);}
  motion.finish();const repeat=f.animations.at(-1), cycle=repeat.steps[0].values.t, phase=motion.steps[0].values.t-.47;
  assert.equal(stars.stopped,undefined);assert.equal(repeat.repeats,true);
  repeat.target.t=cycle; // Creator carries the previous target value into repeatForever.
  const update=fraction=>repeat.steps[0].options.onUpdate(repeat.target,fraction);
  for(let f=0;f<=1;f+=.004){update(f);assert.ok(visible()>=30&&visible()<=56,'no empty frame or burst in the stream');}
  update(1);const seam=art.paths.map(path=>path.flat().map(x=>x.toFixed(6)));
  update(0);assert.deepEqual(art.paths.map(path=>path.flat().map(x=>x.toFixed(6))),seam,'all ribbon poses agree across the repeat seam');
  motion.sample(.97);const opening=art.fills;
  update((.97-.47-phase+2*cycle)%cycle/cycle);assert.equal(art.fills,opening);
  view.close();assert.equal(stars.stopped,true);assert.equal(repeat.stopped,true);assert.equal(f.papers[0].isValid,false);assert.equal(stamps,1);
  view.init(view._model);view.open();f.assets.at(-1).resolve(null);await tick();const missing=f.animations.at(-1);
  missing.sample(.19);assert.equal(seal.active,true);assert.equal(stamps,2,'missing art still stamps the receipt');
  view.close();assert.equal(f.papers[1].isValid,false);
});

test('a stalled receipt icon cannot suppress the stamp or continuous celebration',async()=>{
  const f=fixture(),view=f.view('resultSuccess');let stamps=0;
  view.init({...view._model,collection:{iconPath:'slow'},onVictoryStamp:()=>stamps++});
  view.open();
  await new Promise(resolve=>setTimeout(resolve,450));
  const startup=f.animations.at(-1);
  startup.sample(.2);assert.equal(stamps,1);assert.equal(f.papers.length,1);
  startup.finish();assert.equal(f.animations.at(-1).repeats,true);
  f.assets[0].resolve({rect:{width:30,height:40}});await tick();
  assert.equal(stamps,1);assert.equal(f.papers.length,1);
  view.close();assert.equal(f.papers[0].isValid,false);
});

test('actual success collection load cannot update a reopened view with the same icon path or report obsolete failures',async()=>{
  const f=fixture(), view=f.view('resultSuccess');view._model.collection={iconPath:'same',name:'fruit',count:1,target:1,collected:1,total:12};
  view.open();const old=f.assets[0];view.close();view.open();const fresh=f.assets[1];
  const icon=view.node.getChildByName('ResultPanel').getChildByName('Collection').getChildByName('Icon').getComponent(f.Sprite);
  const current={name:'new',rect:{width:100,height:200}},stale={name:'old',rect:{width:200,height:100}};fresh.resolve(current);await tick();old.resolve(stale);await tick();assert.equal(icon.spriteFrame,current);
  view.close();view.open();const rejected=f.assets[2];view.onDestroy();view.node=null;rejected.reject(Error('obsolete'));await tick();assert.equal(f.errors.length,0);
});

for(const kind of ['tool','progress']) {
  test(`actual ${kind} view detaches stable nodes and remains unavailable after component references are cleared`,()=>{
    const f=fixture(), view=f.view(kind);view.viewRoot=view.node;const node=new f.Node();node.getComponent(f.Button);
    let actions=0;view.bind(node,true,()=>actions++);node.emit('click');assert.equal(actions,1);
    view.close();view.node=null;view.onDestroy();view.onDestroy();node.emit('click');assert.equal(actions,1);assert.equal(node.owned(view),0);assert.equal(view.isAvailable(),false);
  });
}

test('actual MVC captures the emitter, blocks input before close waits, and detaches before model reset even if View.event disappeared',async()=>{
  const f=fixture();let control, events, modelCloses=0;
  class Subject extends f.Control {
    async open(){this._model={close(){modelCloses++;assert.equal(events.owned(control),0);}};this._view=new f.View();events=this._view.event;events.on('action',()=>{},this);}
  }
  control=new Subject();await control.whenOpened();control._view.event=null;
  const first=control.close();assert.equal(control.isClosing,true);assert.equal(first,control.close());await first;
  assert.equal(modelCloses,1);assert.equal(events.owned(control),0);assert.equal(f.errors.length,0);
});

test('actual MVC close during asynchronous opening still detaches the later attached view and closes once',async()=>{
  const f=fixture(), opening=deferred();let events,modelCloses=0;
  class Subject extends f.Control {
    async open(){await opening.promise;this._model={close(){modelCloses++;}};this._view=new f.View();events=this._view.event;events.on('action',()=>{},this);}
  }
  const control=new Subject(), close=control.close();assert.equal(control.isClosing,true);opening.resolve();await close;
  assert.equal(events.owned(control),0);assert.equal(modelCloses,1);assert.equal(f.errors.length,0);
});

for(const kind of ['tool','progress']) {
  test(`actual ${kind} action can close its own popup before async completion without a deadlock, old model write or duplicate notification`,async()=>{
    const f=fixture(), operation=deferred();let control, notifications=0, reads=0;
    const Class=f.load(popup(kind)+'Control.ts')[kind==='tool'?'ToolControl':'ProgressControl'];
    control=new Class(new f.Node(),{read(){reads++;return {rows:[]};},async act(){await control.forceClose();return operation.promise;},closed(){notifications++;}});
    await control.whenOpened();const view=control._view, model=control._model, events=view.event;
    const action=control.act('free-tool:trowel');await tick();assert.equal(control.isClosing,true);assert.equal(notifications,1);assert(Object.isFrozen(model));
    operation.resolve('late feedback');await action;await control.forceClose();assert.equal(notifications,1);assert.equal(reads,1);assert.equal(view.renders,undefined);assert.equal(events.owned(control),0);assert.equal(f.errors.length,0);
  });
}

test('activity expiration during a projection read still refreshes the next frame', async () => {
  const f = fixture(), { ProgressControl } = f.load(popup('progress') + 'Control.ts');
  let key = 'open', reads = 0;
  const control = new ProgressControl(new f.Node(), {
    timedKey: () => key,
    read() {
      const title = key;
      if (reads++ === 0) key = 'closed';
      return { title, rows: [] };
    },
    act() {}, closed() {},
  });
  await control.whenOpened();
  assert.equal(control._model.page.title, 'open');
  control.refreshTimedPage();
  assert.equal(control._model.page.title, 'closed');
  control.refreshTimedPage();
  assert.equal(reads, 2);
  await control.forceClose();
});

test('actual result advertising preserves confirmed business reward but never writes the reset model or refreshes a closed view',async()=>{
  const f=fixture(), result=deferred();let granted=0;
  const Class=f.load(popup('resultSuccess')+'Control.ts').ResultSuccessControl;
  const control=new Class({level:1,transported:1,hasNextLevel:true,adAvailable:true},new f.Node(),{onHome(){},onContinue(){},async onAd(){await result.promise;granted+=40;return 'saved';},canAd:()=>true});
  await control.whenOpened();const view=control._view,model=control._model;const task=control.onAd();assert.equal(view.refreshes,1);
  await control.close();result.resolve();await task;assert.equal(granted,40);assert.equal(view.refreshes,1);assert.notEqual(model.rewardText,'saved');assert.equal(f.errors.length,0);
});

for(const kind of ['resultSuccess','resultFail']) {
  test(`actual ${kind} navigation is single shot and suppressed if the gameplay owner expires while closing`,async()=>{
    const f=fixture(), closing=deferred();let current=true,navigation=0;
    f.ui.close=async view=>{await closing.promise;view.available=false;view.event=null;};
    const Class=f.load(popup(kind)+'Control.ts')[kind==='resultSuccess'?'ResultSuccessControl':'ResultFailControl'];
    const control=new Class({level:1,transported:1,hasNextLevel:true},new f.Node(),{onHome(){navigation++;},onContinue(){navigation++;},canNavigate:()=>current});
    await control.whenOpened();const first=control.onHome();const duplicate=control.onHome();await tick();current=false;closing.resolve();await Promise.all([first,duplicate]);assert.equal(navigation,0);
    const active=new Class({level:1,transported:1,hasNextLevel:true},new f.Node(),{onHome(){navigation++;},onContinue(){navigation++;},canNavigate:()=>true});
    await active.whenOpened();await Promise.all([active.onHome(),active.onHome()]);assert.equal(navigation,1);assert.equal(f.errors.length,0);
  });
}

test('actual social icon resolve and reject during close or after destroy never touch the old page',async()=>{
  for(const phase of ['closing','microtask-closing','destroyed','empty-destroyed']) for(const reject of [false,true]) {
    if(phase==='empty-destroyed'&&!reject) continue;
    const f=fixture(),Class=f.load('assets/Colony/popups/social/script/socialView.ts').ColonySocialView;
    const view=new Class();view.node=new f.Node();view.revision=1;view.ownerAvailable=()=>true;
    const item={kind:'stall',id:'stall',count:1,name:'stall',boardPath:'board'};
    const profileRoot=new f.Node();
    view.profileAvatar=profileRoot.getChildByName('Avatar').getComponent(f.Sprite);
    view.profileInitial=profileRoot.getChildByName('Avatar').getChildByName('Initial').getComponent(f.Label);
    view.themeNameLabel=profileRoot.getChildByName('ThemeName').getComponent(f.Label);
    view.emptyLabel=profileRoot.getChildByName('Street').getChildByName('Empty').getComponent(f.Label);
    for(const [property,name] of [['stallSprite','Stall'],['lanternSprite','Lantern'],['signSprite','Sign'],['planterSprite','Planter']])view[property]=profileRoot.getChildByName('Street').getChildByName(name).getComponent(f.Sprite);
    view.produceSprites=Array.from({length:8},(_,index)=>profileRoot.getChildByName('Street').getChildByName(`Produce${index}`).getComponent(f.Sprite));
    view.profileButtons=['Previous','Next','Follow','Like','Message','Request'].map(name=>profileRoot.getChildByName(name));
    view.profileButtonLabels=view.profileButtons.map(node=>node.getChildByName('Text').getComponent(f.Label));
    view.profile({theme:{items:[item],name:'theme',cleared:1,themeIndex:0},partner:{name:'guest'},avatarColor:'#FFFFFF'},1,()=>{});
    const frame=view.stallSprite.spriteFrame;
    let task;
    if(phase==='empty-destroyed') {view.emptyLabel.node.destroy();assert.equal(view.node.isValid,true);assert.equal(view.ownerAvailable(),true);}
    else if(phase!=='destroyed') {
      const Popup=f.load('assets/Colony/popups/social/script/socialPopupView.ts').ColonySocialPopupView;
      const popup=new Popup();popup.node=new f.Node();popup.socialView=view;
      popup.viewRoot=popup.node; view.ownerAvailable=()=>popup.isAvailable();
      if(phase==='microtask-closing') {
        // Same-tick settled image followed by MK Closing invalidation and real parent-first close helper.
        if(reject)f.assets[0].reject(Error('cancelled'));else f.assets[0].resolve({});
        popup.available=false;f.tool.runParentFunc(popup,'close');task=popup.close();
      } else {popup.close();assert.equal(view.boundNodes.size,0);}
      assert.equal(view.node.isValid,true);assert.equal(view.node.activeInHierarchy,true);
    } else {view.onDestroy();view.isValid=false;view.node=null;}
    if(phase!=='microtask-closing') {if(reject)f.assets[0].reject(Error('cancelled'));else f.assets[0].resolve({});}await task;await tick();assert.equal(f.errors.length,0);assert.equal(view.stallSprite.spriteFrame,frame);
  }
});

test('help fades only the card body, keeps the pending heading, and seats the next row below it',()=>{
  const f=fixture(), Class=f.load('assets/Colony/popups/social/script/socialView.ts').ColonySocialView;
  const Row=f.load('assets/Colony/popups/social/script/socialRow.ts').ColonySocialRow;
  const view=new Class();view.node=new f.Node();view.ownerAvailable=()=>true;
  const rows=Array.from({length:4},()=>{
    const node=new f.Node(), row=node.getComponent(Row);
    for(const key of ['titleLabel','detailLabel','badgeLabel'])row[key]=node.getChildByName(key).getComponent(f.Label);
    row.avatar=node.getChildByName('Avatar').getComponent(f.Sprite);
    row.initialLabel=row.avatar.node.getChildByName('Initial').getComponent(f.Label);
    row.actionButton=node.getChildByName('Button');
    row.actionLabel=row.actionButton.getChildByName('Text').getComponent(f.Label);
    return node;
  });
  const cardByNode=new Map();
  const listNode=new f.Node();listNode.getComponent(f.UITransform).width=650;
  const list=view.list={node:listNode,spacing:12,first:0,count:0,renderItemFn:null,refreshList(count){this.count=count;this.layout();},layout(){
    rows.forEach((row,i)=>{const index=i+this.first;row.active=index<this.count;if(!row.active)return;
      row.getComponent(f.UITransform).setContentSize(590,112);row.setPosition(0,index * -124 || 0,0);this.renderItemFn(row,index);});
  }};
  const paintCard=view.card.bind(view);
  view.card=(node,card,action)=>{cardByNode.set(node,card);return paintCard(node,card,action);};
  const a={action:'help:1',tone:'help',button:'帮忙',enabled:true,name:'伙伴',avatarColor:'#A57339',badge:'',title:'帮忙',detail:''};
  const b={...a,action:'help:2'},c={...b,action:'help:3'};
  const history={...a,action:'noop',tone:'activity',heading:{title:'最近动态',detail:''}};
  const render=(cards,completedHelpActions=[])=>{
    const count=cards.filter(card=>card.tone==='help').length;
    const visible=count?[{...cards[0],heading:{title:`待处理 ${count}`,detail:''}},...cards.slice(1)]:cards;
    view.renderInbox({cards:visible,completedHelpActions},()=>{});
  };
  const buttons=()=>rows.filter(row=>row.active).map(row=>cardByNode.get(row).button);
  const body=row=>row.getComponent(Row).cardBody();
  const alpha=row=>body(row).getComponent(f.UIOpacity).opacity;
  const heading=row=>row.getChildByName('InboxHeading');
  const title=row=>heading(row).getChildByName('HeadingTitle').getComponent(f.Label).string;

  render([a,b,c,history]);
  assert.equal(rows[0].getComponent(f.UITransform).width,650);
  render([a,b,c,history]); // Reprojection after save failure must not start a transition.
  assert.equal(view.exits.size,0);assert.equal(buttons()[0],'帮忙');
  render([b,c,history],[a.action]);
  assert.deepEqual(buttons().slice(0,3),['已帮助','帮忙','帮忙']);
  assert.equal(cardByNode.get(rows[0]).enabled,false);assert.equal(cardByNode.get(rows[1]).enabled,true);
  view.update(.10);assert.equal(alpha(rows[0]),255);assert.equal(rows[1].position.y,-124);
  view.update(.10);assert.ok(alpha(rows[0])>0&&alpha(rows[0])<255);assert.equal(rows[1].position.y,-124);
  assert.equal(heading(rows[0]).parent,rows[0]);assert.equal(title(rows[0]),'待处理 2');
  assert.equal(rows[0].position.x,0);assert.equal(heading(rows[0]).active,true);assert.ok(body(rows[0]).position.x<0);
  list.first=1;list.layout(); // Recycle the faded slot into another action during the exit.
  assert.equal(alpha(rows[0]),255);assert.equal(cardByNode.get(rows[0]).action,b.action);
  list.first=0;list.layout();
  render([c,history],[a.action,b.action]); // A second help can succeed without waiting for the first.
  view.update(.16);
  assert.ok(rows[1].position.y>-124&&rows[1].position.y<0);
  assert.equal(alpha(rows[0]),0);assert.equal(heading(rows[0]).active,true);assert.equal(title(rows[0]),'待处理 1');
  assert.ok(body(rows[1]).position.y<0,'the incoming card clears the heading before the list compacts');
  view.update(.071);
  assert.equal(cardByNode.get(rows[0]).action,b.action);assert.equal(cardByNode.get(rows[1]).action,c.action);
  assert.equal(buttons()[0],'已帮助');assert.equal(view.exits.size,1);
  view.update(.20);
  assert.equal(view.exits.size,0);assert.equal(rows[0].position.y,0);assert.equal(alpha(rows[0]),255);
  assert.equal(cardByNode.get(rows[0]).action,c.action);

  render([history],[]); // Requests can also vanish at rollover without being completed.
  assert.equal(view.exits.size,0);assert.equal(cardByNode.get(rows[0]).heading.title,'最近动态');
  render([c,history]);render([history],[c.action]);view.update(.20);view.onEnable();
  assert.equal(heading(rows[0]).active,true);assert.equal(title(rows[0]),'待处理 0');
  view.update(.08);assert.equal(heading(rows[0]).active,false,'the empty section gets out of the way of recent activity');
  f.game.emit('hide');assert.equal(view.exits.size,0);assert.equal(alpha(rows[0]),255);assert.equal(title(rows[0]),'最近动态');
  render([c,history]);render([history],[c.action]);view.update(.20);view.onDisable();
  assert.equal(list.renderItemFn,null);assert.equal(view.exits.size,0);assert.equal(alpha(rows[0]),255);assert.equal(rows[0].position.x,0);
  assert.equal(f.game.owned(view),0);
});

test('construction fences obsolete theme and destroyed art requests; uses trimmed proportions',async()=>{
  const f=fixture(),Class=f.load('assets/Colony/scripts/views/constructionView.ts').ColonyConstructionView;
  const view=new Class();view.node=new f.Node();view.revision=1;
  const sprite=new f.Node().getComponent(f.Sprite), frame={rect:{width:160,height:240}};
  const obsolete=view.projectFrame('fruit',1,()=>assert.fail('old theme must not project'));
  view.revision=2;
  const current=view.projectFrame('fruit',2,art=>view.fit(sprite,art,140,90));
  assert.equal(f.assets.length,1,'pending theme art is reused');
  f.assets[0].resolve(frame);
  assert.equal(await obsolete,false);assert.equal(await current,true);
  assert.equal(sprite.spriteFrame,frame);assert.equal(sprite.trim,true);
  const fit=view.fit(sprite,frame,140,90);assert.equal(fit.width,60);assert.equal(fit.height,90);
  const late=view.projectFrame('late',2,()=>assert.fail('destroyed page must not project'));
  view.onDestroy();view.isValid=false;view.node=null;
  f.assets[1].reject(Error('cancelled'));assert.equal(await late,false);assert.equal(f.errors.length,0);
});

test('actual toolbar keeps the seven badge hit targets centered and updates only the visible count or plus',async()=>{
  const f=fixture(),Class=f.load('assets/Colony/scripts/views/toolBarView.ts').ColonyToolBarView;
  const view=new Class();view.node=new f.Node();const clicked=[];
  for(const name of ['trowel','slot','compass']) {
    const node=view.node.getChildByName(name+'Button');
    view[name+'Button']=node.getComponent(f.Button);
    view[name+'Count']=node.getChildByName('Status').getComponent(f.Button);
  }
  view.onLoad();
  view.bind((tool,details)=>clicked.push([tool,details]));
  const tools=['trowel','swap','recall','clip','lamp','rake','tray'];
  const labelFor=tool=>view.count(tool).node.children.find(node=>node.name==='BadgeAmount').getComponent(f.Label);
  assert.ok(tools.every(tool=>labelFor(tool).node.position.y===0),'fallback does not get the bitmap correction');
  const texture={}, ink={spriteFrame:{texture}};
  view.setPlayInk(ink);
  for(const tool of tools) {
    const button=view.button(tool), hit=view.count(tool).node;
    const badge=button.node.children.find(node=>node.name==='BadgeArt');
    const label=labelFor(tool);
    const size=hit.getComponent(f.UITransform);
    assert.deepEqual([hit.position.x,hit.position.y],[badge.position.x,badge.position.y]);
    assert.deepEqual([size.width,size.height],[40,38]);
    assert.equal(hit.getComponent(f.Label).enabled,false);
    assert.equal(label.font,ink);
    assert.equal(badge.getComponent(f.Sprite).spriteFrame.texture,texture);
    assert.deepEqual([label.node.position.x,label.node.position.y],[0,3.5]);
    for(const [amount,text] of [[0,'＋'],[1,'1'],[12,'12'],[0,'＋']]) {
      view.setUsed([],5,{[tool]:amount});
      assert.equal(label.string,text);
      assert.equal(button.interactable,true);
    }
    await hit.emit('click');
    await button.node.emit('click');
    assert.deepEqual(clicked.slice(-2),[[tool,true],[tool,false]]);
  }
  assert.equal(clicked.length,14);
});


test('actual shop scroll lane cancels dragged prices, blocks under top-up, and removes stale buttons',async()=>{
  const f=fixture(), Class=f.load('assets/Colony/popups/shop/script/shopView.ts').ColonyShopView;
  const { SUPPLY_BUNDLES }=f.load('assets/Colony/scripts/application/supplyCatalog.ts');
  const view=new Class();view.node=new f.Node();
  for(const key of ['titleLabel','summaryLabel','feedbackLabel'])view[key]=new f.Node(key).getComponent(f.Label);
  const panelNode=view.node.getChildByName('Panel');
  view.closeButton=panelNode.getChildByName('Close');view.backButton=panelNode.getChildByName('Back');
  view.list={node:panelNode.getChildByName('ShopList')};
  const shop={ bundles:SUPPLY_BUNDLES, dailyAction:'daily-diamonds:2027-02-20', dailyAvailable:true, dailyClaimed:false, legacyOffer:false, topUp:null };
  const model={page:{layout:'shop',title:'shop',summary:'',rows:[],shop},feedback:''};
  view.init(model);view.open();
  const panel=panelNode.getComponent(f.UITransform);
  assert.deepEqual([panel.width,panel.height],[750,1667]);
  assert.equal(view.scroller.cancelInnerEvents,true);
  const actions=[];view.event.on('action',x=>actions.push(x));
  const card=view.content.getChildByName('Bundle-start'), price=card.getChildByName('Price');
  await card.emit('click'); await price.emit('start');
  await price.emit('move',{getStartLocation:()=>({x:0,y:0}),getLocation:()=>({x:0,y:55})});
  await price.emit('click');assert.deepEqual(actions,[]);
  assert.ok(!card.children.some(n => n.name === 'Plus' || n.name.startsWith('Gift-')));
  const icon=card.getChildByName('Item-trowel');
  await icon.emit('start');await icon.emit('click');assert.deepEqual(actions,['shop-item:trowel:3-base']);
  await price.emit('start');await price.emit('click');assert.deepEqual(actions,['shop-item:trowel:3-base','buy-bundle:start']);
  shop.topUp={price:100,short:70};view.render(); await price.emit('click');await icon.emit('click');
  assert.deepEqual(actions,['shop-item:trowel:3-base','buy-bundle:start']);
  await view.overlay.getChildByName('RechargeSheet').getChildByName('CloseTopUp').emit('click');
  assert.deepEqual(actions,['shop-item:trowel:3-base','buy-bundle:start','top-up-close']);
  shop.topUp=null;shop.dailyAvailable=false;view.render();await price.emit('click');
  assert.equal(price.owned(view),0);assert.equal(icon.owned(view),0);assert.equal(actions.length,3);
  const current=view.content.getChildByName('Bundle-start').getChildByName('Price');
  view.close();assert.equal(current.owned(view),0);assert.equal(f.errors.length,0);
});
