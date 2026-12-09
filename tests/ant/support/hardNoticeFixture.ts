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
  class Label { static HorizontalAlign = { CENTER: 0 }; static VerticalAlign = { CENTER: 0 }; }
  class View { ribbon=new Node();title={node:new Node()}; }
  const hideListeners = new Set<() => void>();
  const cc={ Color, Graphics, Label, Node, Sprite, Vec3, UIOpacity:class {}, Game:{EVENT_HIDE:'hide'},
    game:{on(_name,fn){hideListeners.add(fn);},off(_name,fn){hideListeners.delete(fn);}},
    UITransform:class {
      width = 750; height = 1334;
      setContentSize(width, height) { Object.assign(this,{width,height}); }
      convertToNodeSpaceAR(p,out) { Object.assign(out,p); }
    }, Widget:class {},
    instantiate() {
      const root=new Node();roots.push(root);root.addComponent(View);root.addComponent(Sprite);
      root.addComponent(cc.UITransform);
      const icon=new Node('WarningIcon');icon.parent=root;icon.setPosition(0,45,0);
      return root;
    },
    Tween:{stopAllByTarget(target) { const tween=animations.find(a=>a.target===target);if(tween)tween.stopped=true; } },
    tween:target=>({target,to(duration,_values,options){this.duration=duration;this.update=options.onUpdate;return this;},
      call(callback) { this.done=callback;return this; },start() { animations.push(this); },
      step(time) { this.target.time=time;this.update(); } }),
  };
  const {HardLevelNotice}=load('hardLevelNotice',{cc,'../views/hardLevelNoticeView':{ColonyHardLevelNoticeView:View},
    '../colonyUtil':{ColonyUtil:{applyUiLayer(){}}}, '../views/toolBarView':{
      ColonyToolBarView:{paintTrialIcon(art,tool){art.tool=tool;}}}});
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
  assert.equal(queen.getChildByName('QueenEncouragement').getComponent(Label).string,'别急，我们一起搬！');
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
  const cue = {tool:'lamp',pool:['lamp','recall'],shovel:null,target:()=>target,onLanding:()=>{grants++;}};
  const supply=notice.show({},parent,()=>true,cue,portrait).then(result=>{finished=true;return result;});
  const root=roots.at(-1), reel=root.getChildByName('HardSupplyReel'), arrow=root.getChildByName('HardSupplyArrow');
  const flight=parent.getChildByName('HardSupplyFlight'), spin=animations.at(-1), art=reel.getComponent(Graphics);
  const face=root.getChildByName('HardLevelQueen'), ribbon=root.getComponent(View).ribbon;
  const halo=face.getChildByName('QueenHalo'), haloOpacity=halo.getComponent(cc.UIOpacity);
  assert.equal(reel.active,false); assert.equal(arrow.active,false); assert.equal(flight.active,false);
  assert.equal(reel.children.length,0,'icon drawing has no caption, quantity, or controls');
  root.getComponent(cc.UITransform).setContentSize(750,1000);
  spin.step(1.14);assert.equal(face.active,true);assert.equal(halo.active,false,'queen slides in alone');
  spin.step(1.414);assert.equal(halo.active,false,'wait until the queen settles');
  spin.step(1.7);assert.ok(halo.active&&haloOpacity.opacity>0&&haloOpacity.opacity<255);
  assert.equal(arrow.active,false);assert.equal(reel.active,false);
  spin.step(2.416);assert.equal(haloOpacity.opacity,255);assert.equal(halo.scale.x,1);assert.equal(arrow.active,true);
  spin.step(2.914);assert.equal(reel.active,false,'the arrow leads the reel during the half-second hold');assert.equal(ribbon.active,true);
  spin.step(2.916);assert.equal(reel.active,true);assert.equal(art.tool,'recall');
  assert.equal(face.position.y,-1000/6);assert.equal(ribbon.position.y,1000/6);assert.equal(root.getComponent(Sprite).color.a,175);
  spin.step(3.13);assert.ok(face.active&&reel.active&&arrow.active&&!ribbon.active);
  assert.ok(face.position.x < arrow.position.x && arrow.position.x < reel.position.x);
  const initialSize = reel.scale.x;
  spin.step(3.776);assert.equal(art.tool,'lamp');assert.equal(flight.active,false);
  const winnerCenter = reel.position.clone();
  spin.step(4.154);assert.equal(reel.scale.x,initialSize*1.5);assert.deepEqual(reel.position,winnerCenter);
  spin.step(4.155);assert.equal(root.active,false);assert.equal(flight.active,true);assert.equal(flight.getComponent(Graphics).tool,'lamp');
  assert.deepEqual(flight.position,winnerCenter);assert.equal(flight.scale.x,initialSize*1.5);assert.equal(grants,0);
  target.setPosition(176,-560,0);
  spin.step(4.556);assert.deepEqual(flight.position,target.position);assert.equal(flight.active,false);assert.equal(grants,1);
  spin.step(4.655);assert.ok(target.scale.x>1.29*originalScale.x);
  await Promise.resolve();assert.equal(finished,false,'do not release the count update until after the receiving icon pulse');
  spin.step(spin.duration);spin.done();assert.equal(await supply,true);assert.equal(grants,1);
  assert.deepEqual(target.scale,originalScale);assert.equal(flight.isValid,false);assert.equal(root.isValid,false);
  const waiting=notice.show({},parent,()=>true,cue,portrait);
  const duringHalo=animations.at(-1), waitingRoot=roots.at(-1);
  duringHalo.step(2.1);notice.dispose();duringHalo.done();
  assert.equal(await waiting,false);assert.equal(waitingRoot.getChildByName('HardLevelQueen').getChildByName('QueenHalo').isValid,false);
  const interrupted=notice.show({},parent,()=>true,cue);
  const late=animations.at(-1);late.step(4.3);notice.dispose();late.done();
  assert.equal(await interrupted,false);assert.equal(grants,1,'cancelling an in-flight award never delivers it');
  const pulsing=notice.show({},parent,()=>true,cue);
  const afterLanding=animations.at(-1);afterLanding.step(4.66);notice.dispose();afterLanding.done();
  assert.equal(await pulsing,false);assert.deepEqual(target.scale,originalScale);assert.equal(grants,2);
  assert.equal(await notice.show(null,parent,()=>true,cue),true,'missing optional visual never revokes a valid supply');
  assert.equal(grants,3);

  const spoken: string[] = [];
  const voice = (name: string) => { spoken.push(name); return () => spoken.push(`stop:${name}`); };
  const voiced = notice.show({},parent,()=>true,undefined,portrait,voice), duet=animations.at(-1);
  duet.step(.04);assert.deepEqual(spoken,[]);
  duet.step(.08);duet.step(.13);duet.step(1.414);assert.deepEqual(spoken,['hard-warning']);
  duet.step(1.42);duet.step(1.50);
  assert.deepEqual(spoken,['hard-warning','stop:hard-warning','hard-queen']);
  assert.equal(hideListeners.size,1);
  for (const hide of hideListeners) hide();
  assert.deepEqual(spoken,['hard-warning','stop:hard-warning','hard-queen','stop:hard-queen']);
  notice.dispose();await voiced;assert.equal(hideListeners.size,0);assert.equal(spoken.length,4);
  const hidden = notice.show({},parent,()=>true,undefined,portrait,voice), hiddenClock=animations.at(-1);
  for (const hide of hideListeners) hide();
  hiddenClock.step(.08);hiddenClock.step(1.42);notice.dispose();await hidden;
  assert.equal(spoken.length,4,'no queued voice is played after backgrounding');
  const skipped = notice.show({},parent,()=>true,undefined,portrait,voice), skippedClock=animations.at(-1);
  skippedClock.step(2.42);notice.dispose();await skipped;
  assert.equal(spoken.length,4,'do not catch up voice from an already elapsed beat');
  assert.equal(hideListeners.size,0);
}
