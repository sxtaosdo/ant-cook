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
    isValid = true; active = true; position = new Vec3(0,-100); components = new Map();
    addComponent(Type) { const c=new Type();c.node=this; this.components.set(Type,c);return c; }
    getComponent(Type) { return this.components.get(Type); }
    setPosition(x,y,z) { this.position = typeof x === 'object' ? x.clone() : new Vec3(x,y,z); }
    setScale(x,y,z) { this.scale = new Vec3(x,y,z); }
    setSiblingIndex() {} getSiblingIndex() { return 0; }
  }
  class Label { static HorizontalAlign = { CENTER: 0 }; static VerticalAlign = { CENTER: 0 }; }
  class View { ribbon=new Node();title={node:new Node()}; }
  const cc={ Color, Graphics, Label, Node, Sprite, Vec3, UIOpacity:class {},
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
      TOOL_NAMES:{lamp:'探照灯',recall:'召回哨'},ColonyToolBarView:{paintTrialIcon(art,tool){art.tool=tool;}}}});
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
  firstFx.step(1.92);assert.equal(warning.active,true);assert.equal(queen.active,false);
  assert.deepEqual(warning.position,settled);
  firstFx.step(1.94);assert.equal(queen.active,true);assert.ok(queen.position.x < -375,'queen begins beyond the left edge');
  firstFx.step(2.39);assert.equal(warning.active,true);assert.equal(queen.active,true);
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
  const target = new Node('Badge'); target.setPosition(170,-600,0);
  const portrait = { rect: { width: 540, height: 720 } };
  const supply=notice.show({},parent,()=>true,{tool:'lamp',pool:['lamp','recall'],shovel:null,target:()=>target},portrait);
  const root=roots.at(-1), reel=root.children.find(n=>n.name==='HardSupplyReel'), flight=parent.children.find(n=>n.name==='HardSupplyFlight');
  const spin=animations.at(-1), art=reel.children.find(n=>n.name==='ReelTool').getComponent(Graphics);
  const face=root.getChildByName('HardLevelQueen'), ribbon=root.getComponent(View).ribbon;
  const halo=face.getChildByName('QueenHalo'), haloOpacity=halo.getComponent(cc.UIOpacity);
  assert.equal(reel.active,false); assert.equal(flight.active,false);
  root.getComponent(cc.UITransform).setContentSize(750,1000);
  spin.step(2.10);assert.equal(face.active,true);assert.equal(halo.active,false,'queen slides in alone');
  spin.step(2.379);assert.equal(halo.active,false,'wait until the bounce settles');
  spin.step(2.6);assert.equal(halo.active,true);assert.ok(haloOpacity.opacity>0&&haloOpacity.opacity<255);
  assert.equal(reel.active,false);
  spin.step(3.38);assert.equal(haloOpacity.opacity,255);assert.equal(halo.scale.x,1);assert.equal(reel.active,false);
  spin.step(3.879);assert.equal(haloOpacity.opacity,255);assert.equal(face.active,true);assert.equal(reel.active,false,'full halo holds for half a second');assert.equal(ribbon.active,true);
  spin.step(3.881);assert.equal(reel.active,true);assert.equal(haloOpacity.opacity,255);
  assert.equal(face.position.y,-1000/6);assert.equal(ribbon.position.y,1000/6);
  assert.equal(root.getComponent(Sprite).color.a,175);
  spin.step(3.98);assert.equal(reel.active,true);assert.equal(art.tool,'recall');
  spin.step(4.09);assert.equal(face.active,true);assert.equal(ribbon.active,false);assert.equal(reel.active,true);
  assert.ok(reel.position.x > 0 && face.position.x < 0);
  assert.ok(Math.abs(reel.position.y - face.position.y) <= 16);
  spin.step(4.79);assert.equal(art.tool,'lamp');assert.equal(flight.active,false);assert.equal(face.active,true);
  spin.step(5.12);assert.equal(root.active,false);assert.equal(flight.active,true);assert.equal(flight.getComponent(Graphics).tool,'lamp');
  assert.ok(Math.abs(flight.position.x - reel.position.x) < 1);
  assert.ok(Math.abs(flight.position.y - (reel.position.y - 4 * reel.scale.x)) < 1);
  target.setPosition(176,-560,0); spin.step(spin.duration);assert.deepEqual(flight.position,target.position);
  spin.done();assert.equal(await supply,true);assert.equal(flight.isValid,false);assert.equal(root.isValid,false);
  const waiting=notice.show({},parent,()=>true,{tool:'lamp',pool:['lamp'],shovel:null,target:()=>target},portrait);
  const duringHalo=animations.at(-1), waitingRoot=roots.at(-1);
  duringHalo.step(3.5);notice.dispose();duringHalo.done();
  assert.equal(await waiting,false);assert.equal(waitingRoot.getChildByName('HardLevelQueen').getChildByName('QueenHalo').isValid,false);
  const interrupted=notice.show({},parent,()=>true,{tool:'lamp',pool:['lamp'],shovel:null,target:()=>target});
  const late=animations.at(-1);late.step(5.22);notice.dispose();late.done();
  assert.equal(await interrupted,false,'cancelling an in-flight award never delivers it');
  assert.equal(await notice.show(null,parent,()=>true,{tool:'lamp',pool:['lamp'],shovel:null,target:()=>target}),true,
    'missing optional visual never revokes a valid supply');
}
