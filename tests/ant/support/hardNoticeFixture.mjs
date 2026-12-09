import assert from 'node:assert/strict';

export async function checkHardNotice(load) {
  const animations = [], roots = [];
  class Vec3 { constructor(x=0,y=0,z=0) { Object.assign(this,{x,y,z}); } clone() { return new Vec3(this.x,this.y,this.z); } }
  class Color { constructor(r,g,b,a) { Object.assign(this,{r,g,b,a}); } clone() { return new Color(this.r,this.g,this.b,this.a); } }
  class Sprite { color = new Color(20,20,38,175); }
  class Graphics { points = []; clear() { this.points.length = 0; } moveTo(x,y) { this.points.push([x,y]); } lineTo() {} close() {} stroke() {} fill() {} roundRect() {} }
  const sweeps = [];
  class Node {
    constructor(name) { this.name=name; if (name === 'HardLevelSweep') sweeps.push(this); }
    children = [];
    set parent(node) { this.owner=node; node.children.push(this); } get parent() { return this.owner; }
    get worldPosition() { return this.position; }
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
    UITransform:class { setContentSize() {} convertToNodeSpaceAR(p,out) { Object.assign(out,p); } }, Widget:class {},
    instantiate() { const root=new Node();roots.push(root);root.addComponent(View);root.addComponent(Sprite);return root; },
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
  assert.equal(first.parent,parent);assert.equal(first.active,true,'visible synchronously from a boot-loaded prefab');
  assert.ok(first.getComponent(Sprite).color.a>=175);assert.ok(first.getComponent(View).ribbon.scale.x<1);
  firstFx.step(.24);assert.ok(first.getComponent(View).ribbon.scale.x>1);
  assert.equal(firstFx.duration,1.76);
  const sweep = sweeps[0].getComponent(Graphics);
  firstFx.step(.32);const firstLight=sweep.points[0][0];
  firstFx.step(1.36);assert.ok(Math.abs(sweep.points[0][0]-firstLight)<1e-9,'sweep still loops during the shorter hold');
  assert.equal(first.getComponent(Sprite).color.a,175);
  firstFx.step(1.65);assert.ok(first.getComponent(Sprite).color.a<175);
  firstFx.done();await task;assert.equal(first.isValid,false);assert.equal(firstFx.stopped,true);
  let current=true;
  const beforeChange=notice.show({},parent,()=>current);const out=roots.at(-1), changing=animations.at(-1);
  current=false;changing.step(.2);await beforeChange;assert.equal(out.isValid,false);assert.equal(changing.stopped,true);
  const retry=notice.show({},parent,()=>true), newest=roots.at(-1), fx=animations.at(-1);
  changing.done();assert.equal(newest.isValid,true,'stale completion cannot retire the next notice');
  notice.dispose();notice.dispose();await retry;assert.equal(newest.isValid,false);assert.equal(fx.stopped,true);
  const target = new Node('Badge'); target.setPosition(170,-600,0);
  const supply=notice.show({},parent,()=>true,{tool:'lamp',pool:['lamp','recall'],shovel:null,target:()=>target});
  const root=roots.at(-1), reel=root.children.find(n=>n.name==='HardSupplyReel'), flight=parent.children.find(n=>n.name==='HardSupplyFlight');
  const spin=animations.at(-1), art=reel.children.find(n=>n.name==='ReelTool').getComponent(Graphics);
  assert.equal(reel.active,false); assert.equal(flight.active,false);
  spin.step(1.2);assert.equal(reel.active,true);assert.equal(art.tool,'recall');
  spin.step(2.06);assert.equal(art.tool,'lamp');assert.equal(flight.active,false);
  spin.step(2.45);assert.equal(root.active,false);assert.equal(flight.active,true);assert.equal(flight.getComponent(Graphics).tool,'lamp');
  target.setPosition(176,-560,0); spin.step(spin.duration);assert.deepEqual(flight.position,target.position);
  spin.done();await supply;assert.equal(flight.isValid,false);assert.equal(root.isValid,false);
}
