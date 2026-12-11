import assert from 'node:assert/strict';

export async function checkHardNotice(load) {
  const animations = [], roots = [];
  class Vec3 { constructor(x=0,y=0,z=0) { Object.assign(this,{x,y,z}); } clone() { return new Vec3(this.x,this.y,this.z); } }
  class Color { constructor(r,g,b,a) { Object.assign(this,{r,g,b,a}); } clone() { return new Color(this.r,this.g,this.b,this.a); } }
  class Sprite { static SizeMode = { CUSTOM: 0 }; color = new Color(20,20,38,175); }
  class Graphics { points = []; clear() { this.points.length = 0; } moveTo(x,y) { this.points.push([x,y]); } lineTo() {} close() {} stroke() {} fill() {} roundRect() {} circle() {} }
  const sweeps = [];
  class Node {
    constructor(name) { this.name=name; if (name === 'HardLevelSweep') sweeps.push(this); }
    children = [];
    set parent(node) { this.owner=node; node.children.push(this); } get parent() { return this.owner; }
    get worldPosition() { return this.position; }
    getChildByName(name) { return this.children.find(child => child.name === name); }
    destroy() { assert.equal(this.isValid,true);this.isValid=false; for(const child of this.children)child.destroy(); }
    isValid = true; active = true; position = new Vec3(0,-100); scale = new Vec3(1,1,1); components = new Map();
    addComponent(Type) { const c=new Type();c.node=this; this.components.set(Type,c);return c; }
    getComponent(Type) { return this.components.get(Type); }
    setPosition(x,y,z) { this.position = typeof x === 'object' ? x.clone() : new Vec3(x,y,z); }
    setScale(x,y,z) { this.scale = typeof x === 'object' ? x.clone() : new Vec3(x,y,z); }
    setSiblingIndex() {} getSiblingIndex() { return 0; }
  }
  class Label { string = ''; }
  class View {
    ribbon=new Node(); title=new Node().addComponent(Label);
    constructor() { this.title.node.parent=this.ribbon; }
  }
  const hideListeners = new Set<() => void>();
  const cc={ Color, Graphics, Label, Node, Sprite, Vec3, UIOpacity:class {}, Game:{EVENT_HIDE:'hide'},
    game:{on(_name,fn){hideListeners.add(fn);},off(_name,fn){hideListeners.delete(fn);}},
    UITransform:class {
      width = 750; height = 1334;
      setContentSize(width, height) { Object.assign(this,{width,height}); }
      convertToNodeSpaceAR(p,out) { Object.assign(out,p); }
    }, Widget:class {},
    instantiate() {
      const root=new Node();roots.push(root);root.addComponent(View).ribbon.parent=root;root.addComponent(Sprite);
      root.addComponent(cc.UITransform);
      const icon=new Node('WarningIcon');icon.parent=root;icon.setPosition(0,45,0);icon.addComponent(Label).string='⚠';
      return root;
    },
    Tween:{stopAllByTarget(target) { const tween=animations.find(a=>a.target===target);if(tween)tween.stopped=true; } },
    tween:target=>({target,to(duration,_values,options){this.duration=duration;this.update=options.onUpdate;return this;},
      call(callback) { this.done=callback;return this; },start() { animations.push(this); },
      step(time) { this.target.time=time;this.update(); } }),
  };
  const {HardLevelNotice}=load('hardLevelNotice',{cc,'../views/hardLevelNoticeView':{ColonyHardLevelNoticeView:View},
    '../colonyUtil':{ColonyUtil:{applyUiLayer(){}}}, '../views/toolBarView':{
      ColonyToolBarView:{paintTrialIcon(art,tool){art.tool=tool;art.paintCount=(art.paintCount??0)+1;}}}});
  const notice=new HardLevelNotice(), parent=new Node('Parent'); parent.addComponent(cc.UITransform);
  await notice.show(null,parent,()=>true);
  await notice.show({},parent,()=>false);assert.equal(roots.length,0);
  const task=notice.show({},parent,()=>true), first=roots[0], firstFx=animations[0];
  const warning=first.getComponent(View).ribbon, queen=first.getChildByName('HardLevelQueen');
  assert.equal(first.parent,parent);assert.equal(first.active,true,'visible synchronously from a boot-loaded prefab');
  assert.equal(warning.active,true);assert.equal(queen.active,false);
  assert.equal(first.getComponent(Sprite).color.a,175);assert.ok(warning.scale.x<1);
  const icon=first.getChildByName('WarningIcon');
  assert.ok(warning.position.x>375,'warning begins beyond the right edge');
  assert.equal(icon.position.x,warning.position.x);
  firstFx.step(.24);assert.ok(warning.scale.x>.68);
  assert.ok(sweeps[0].getComponent(Graphics).points.length > 0);
  firstFx.step(.43);const settled=warning.position.clone();
  assert.ok(settled.x>0);assert.equal(settled.y,1334/6);assert.equal(warning.scale.x,.68);
  firstFx.step(.964);assert.equal(warning.active,true);assert.equal(queen.active,false);
  assert.deepEqual(warning.position,settled);
  firstFx.step(.966);assert.equal(queen.active,true);assert.ok(queen.position.x < -375,'queen begins beyond the left edge');
  firstFx.step(1.416);assert.equal(warning.active,true);assert.equal(queen.active,true);
  assert.ok(queen.position.x<0);assert.equal(queen.position.y,-1334/6);
  assert.equal(first.getComponent(View).title.string,'困难关');
  assert.equal(queen.children.length,0,'no fake aid badge or caption in a no-supply round');
  assert.equal(first.getComponent(Sprite).color.a,175,'one shade covers the entire face-off');
  firstFx.step(firstFx.duration);firstFx.done();assert.equal(await task,false);
  assert.equal(first.isValid,false);assert.equal(firstFx.stopped,true);
  let current=true;
  const beforeChange=notice.show({},parent,()=>current);const out=roots.at(-1), changing=animations.at(-1);
  current=false;changing.step(.2);assert.equal(await beforeChange,false);assert.equal(out.isValid,false);assert.equal(changing.stopped,true);
  const retry=notice.show({},parent,()=>true), newest=roots.at(-1), fx=animations.at(-1);
  changing.done();assert.equal(newest.isValid,true,'stale completion cannot retire the next notice');
  notice.dispose();notice.dispose();await retry;assert.equal(newest.isValid,false);assert.equal(fx.stopped,true);
  const target = new Node('ToolIcon'); target.setPosition(170,-600,0); target.setScale(.9, .95, 1);
  const originalScale = target.scale.clone(), portrait = { rect: { width: 540, height: 720 } };
  let grants = 0, finished = false;
  const cue = {tool:'lamp',shovel:null,delivery:{amount:1,pool:['lamp','recall'],target:()=>target,onLanding:()=>{grants++;}}};
  const supply=notice.show({},parent,()=>true,cue,portrait).then(result=>{finished=true;return result;});
  const root=roots.at(-1), reel=root.getChildByName('HardSupplyReel'), arrow=root.getChildByName('HardSupplyArrow');
  const flight=parent.getChildByName('HardSupplyFlight'), spin=animations.at(-1), art=reel.getComponent(Graphics);
  const face=root.getChildByName('HardLevelQueen'), ribbon=root.getComponent(View).ribbon;
  const halo=face.getChildByName('QueenHalo'), haloOpacity=halo.getComponent(cc.UIOpacity), badge=face.getChildByName('QueenAidBadge');
  const labels = (node) => node.children.flatMap(labels).concat(node.getComponent(Label)?.string || []);
  assert.deepEqual(labels(root).sort(), ['困难关', '⚠'].sort(), 'the warning title is the only text; the warning glyph is a symbol');
  assert.ok(badge.getComponent(Graphics)); assert.equal(badge.active,false);
  assert.equal(reel.active,false); assert.equal(arrow.active,false); assert.equal(flight.active,false);
  assert.equal(reel.children.length,0,'icon drawing has no caption, quantity, or controls');
  root.getComponent(cc.UITransform).setContentSize(750,1000);
  spin.step(1.14);assert.equal(face.active,true);assert.equal(halo.active,false,'queen slides in alone');
  spin.step(1.414);assert.equal(halo.active,false,'wait until the queen settles');assert.equal(badge.active,false);
  spin.step(1.7);assert.ok(halo.active&&haloOpacity.opacity>0&&haloOpacity.opacity<255);
  assert.equal(badge.active,true);assert.equal(badge.getComponent(cc.UIOpacity).opacity,255);
  assert.equal(arrow.active,false);assert.equal(reel.active,false);
  spin.step(2.416);assert.equal(haloOpacity.opacity,255);assert.equal(halo.scale.x,1);assert.equal(arrow.active,false);
  spin.step(2.776);assert.equal(arrow.active,true);
  spin.step(3.274);assert.equal(reel.active,false,'the arrow leads the reel during the half-second hold');assert.equal(ribbon.active,true);
  spin.step(3.276);assert.equal(reel.active,true);assert.equal(art.tool,'recall');
  assert.equal(face.position.y,-1000/6);assert.equal(ribbon.position.y,1000/6);assert.equal(root.getComponent(Sprite).color.a,175);
  for (const [i, at] of [.144, .288, .434, .592, .774, .986, 1.262, 1.590].entries()) {
    spin.step(3.275 + at - .001);assert.equal(art.paintCount,i+1);
    spin.step(3.275 + at + .001);assert.equal(art.paintCount,i+2,'one visual change at each extended audio tick');
  }
  assert.ok(face.active&&reel.active&&arrow.active&&!ribbon.active);
  assert.ok(face.position.x < arrow.position.x && arrow.position.x < reel.position.x);
  const initialSize = reel.scale.x;
  spin.step(4.994);assert.equal(art.tool,'recall','still spinning just before 1.72 seconds');assert.equal(grants,0);
  spin.step(4.996);assert.equal(art.tool,'lamp');assert.equal(flight.active,false);
  const winnerCenter = reel.position.clone();
  spin.step(5.374);assert.equal(reel.scale.x,initialSize*1.5);assert.deepEqual(reel.position,winnerCenter);
  spin.step(5.3751);assert.equal(root.active,false);assert.equal(flight.active,true);assert.equal(flight.getComponent(Graphics).tool,'lamp');
  assert.ok(Math.abs(flight.position.x-winnerCenter.x)<.001);assert.ok(Math.abs(flight.position.y-winnerCenter.y)<.06);
  assert.ok(Math.abs(flight.scale.x-initialSize*1.5)<.001);assert.equal(grants,0);
  target.setPosition(176,-560,0);
  spin.step(5.776);assert.deepEqual(flight.position,target.position);assert.equal(flight.active,false);assert.equal(grants,1);
  spin.step(5.875);assert.ok(target.scale.x>1.29*originalScale.x);
  await Promise.resolve();assert.equal(finished,false,'do not release the count update until after the receiving icon pulse');
  spin.step(spin.duration);spin.done();assert.equal(await supply,true);assert.equal(grants,1);
  assert.deepEqual(target.scale,originalScale);assert.equal(flight.isValid,false);assert.equal(root.isValid,false);
  const waiting=notice.show({},parent,()=>true,cue,portrait);
  const duringHalo=animations.at(-1), waitingRoot=roots.at(-1);
  duringHalo.step(2.1);notice.dispose();duringHalo.done();
  assert.equal(await waiting,false);assert.equal(waitingRoot.getChildByName('HardLevelQueen').getChildByName('QueenHalo').isValid,false);
  assert.equal(waitingRoot.getChildByName('HardLevelQueen').getChildByName('QueenAidBadge').isValid,false);
  const interrupted=notice.show({},parent,()=>true,cue);
  const late=animations.at(-1);late.step(5.60);notice.dispose();late.done();
  assert.equal(await interrupted,false);assert.equal(grants,1,'cancelling an in-flight award never delivers it');
  const pulsing=notice.show({},parent,()=>true,cue);
  const afterLanding=animations.at(-1);afterLanding.step(5.88);notice.dispose();afterLanding.done();
  assert.equal(await pulsing,false);assert.deepEqual(target.scale,originalScale);assert.equal(grants,2);
  assert.equal(await notice.show(null,parent,()=>true,cue),true,'missing optional visual never revokes a valid supply');
  assert.equal(grants,3);

  const sounded: string[] = [], stopped: string[] = [];
  const sound = (name: string) => { sounded.push(name); return () => stopped.push(name); };
  let queenArrivals = 0;
  const onQueenLanded = () => { queenArrivals++; };
  const scored = notice.show({},parent,()=>true,cue,portrait,sound,onQueenLanded), clock=animations.at(-1);
  clock.step(.039);assert.deepEqual(sounded,[]);
  clock.step(.05);clock.step(.13);clock.step(1.414);assert.deepEqual(sounded,['hard-alert']);
  assert.equal(queenArrivals,0);
  clock.step(1.42);clock.step(1.50);clock.step(3.274);assert.deepEqual(sounded,['hard-alert','hard-chatter']);
  assert.equal(queenArrivals,1,'the pallet reveal starts once, with the halo');
  clock.step(3.276);clock.step(4.30);clock.step(4.994);assert.deepEqual(sounded,['hard-alert','hard-chatter','hard-reel']);
  clock.step(4.996);clock.step(5.10);assert.deepEqual(sounded,['hard-alert','hard-chatter','hard-reel','hard-result']);
  for (const hide of hideListeners) hide();
  assert.deepEqual(stopped,sounded);
  notice.dispose();await scored;assert.equal(hideListeners.size,0);
  assert.equal(grants,3,'cues do not award before the flight lands');
  const hidden = notice.show({},parent,()=>true,cue,portrait,sound), hiddenClock=animations.at(-1);
  for (const hide of hideListeners) hide();
  hiddenClock.step(.08);hiddenClock.step(1.42);hiddenClock.step(3.28);hiddenClock.step(5.01);notice.dispose();await hidden;
  assert.equal(sounded.length,4,'no queued cue is played after backgrounding');
  const skipped = notice.show({},parent,()=>true,cue,portrait,sound), skippedClock=animations.at(-1);
  skippedClock.step(3.28);skippedClock.step(5.30);notice.dispose();await skipped;
  assert.deepEqual(sounded.slice(4),['hard-reel'],'do not catch up stale cues after a skipped beat');
  assert.deepEqual(stopped,sounded);
  const fallback = notice.show({},parent,()=>true,undefined,undefined,sound,onQueenLanded), fallbackClock=animations.at(-1);
  fallbackClock.step(.05);fallbackClock.step(1.42);fallbackClock.step(2.92);notice.dispose();await fallback;
  assert.equal(queenArrivals,1,'the portrait fallback does not trigger the queen entrance');
  assert.deepEqual(sounded.slice(5),['hard-alert'],'without the halo or supply, play only the alert');
  assert.equal(hideListeners.size,0);

  const display = {tool:cue.tool,shovel:cue.shovel}, flightCount = parent.children.filter(n => n.name === 'HardSupplyFlight').length;
  const retryCues: string[] = [];
  const displayTask = notice.show({},parent,()=>true,display,portrait,name=>{retryCues.push(name);},onQueenLanded);
  const displayRoot=roots.at(-1), displayClock=animations.at(-1), displayIcon=displayRoot.getChildByName('HardSupplyReel');
  displayRoot.getComponent(cc.UITransform).setContentSize(750,1000);
  assert.equal(displayRoot.getChildByName('HardLevelQueen').getChildByName('QueenAidBadge'),undefined);
  displayClock.step(.05);displayClock.step(1.42);displayClock.step(3.274);assert.equal(displayIcon.active,false);
  displayClock.step(3.276);assert.equal(displayIcon.active,true);
  assert.equal(displayIcon.getComponent(cc.UIOpacity).opacity,255);
  assert.deepEqual(displayIcon.position,winnerCenter);
  assert.equal(displayIcon.scale.x,initialSize*1.5);
  displayClock.step(3.52);assert.deepEqual(displayIcon.position,winnerCenter);
  const displayArt=displayIcon.getComponent(Graphics);
  assert.equal(displayArt.tool,'lamp');assert.equal(displayArt.paintCount,1,'the same tool stays still with no reel ticks');
  assert.ok(displayClock.duration<spin.duration);
  displayClock.step(displayClock.duration);displayClock.done();assert.equal(await displayTask,false);
  assert.equal(displayRoot.isValid,false);
  assert.deepEqual(retryCues,['hard-alert','hard-chatter']);
  assert.equal(queenArrivals,2);
  assert.equal(parent.children.filter(n => n.name === 'HardSupplyFlight').length,flightCount,'retry does not even create a flight');
  assert.deepEqual(target.scale,originalScale);
  assert.equal(await notice.show(null,parent,()=>true,display,portrait),false);
  const cancelled = notice.show({},parent,()=>true,display,portrait), cancelledClock=animations.at(-1), cancelledRoot=roots.at(-1);
  cancelledClock.step(3.3);notice.dispose();cancelledClock.done();assert.equal(await cancelled,false);
  assert.equal(cancelledRoot.isValid,false);assert.equal(cancelledClock.stopped,true);assert.equal(grants,3);
  assert.equal(hideListeners.size,0);
}
