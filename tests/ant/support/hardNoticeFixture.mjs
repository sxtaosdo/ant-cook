import assert from 'node:assert/strict';

export async function checkHardNotice(load) {
  const animations = [], roots = [];
  class Vec3 { constructor(x=0,y=0,z=0) { Object.assign(this,{x,y,z}); } clone() { return new Vec3(this.x,this.y,this.z); } }
  class Color { constructor(r,g,b,a) { Object.assign(this,{r,g,b,a}); } clone() { return new Color(this.r,this.g,this.b,this.a); } }
  class Sprite { color = new Color(20,20,38,175); }
  class Graphics { points = []; clear() { this.points.length = 0; } moveTo(x,y) { this.points.push([x,y]); } lineTo() {} close() {} stroke() {} fill() {} }
  const sweeps = [];
  class Node {
    constructor(name) { if (name === 'HardLevelSweep') sweeps.push(this); }
    isValid = true; active = true; position = new Vec3(0,-100); components = new Map();
    addComponent(Type) { const c=new Type();c.node=this; this.components.set(Type,c);return c; }
    getComponent(Type) { return this.components.get(Type); }
    setPosition(x,y,z) { this.position = typeof x === 'object' ? x.clone() : new Vec3(x,y,z); }
    setScale(x,y,z) { this.scale = new Vec3(x,y,z); }
    setSiblingIndex() {} getSiblingIndex() { return 0; }
    destroy() { assert.equal(this.isValid,true);this.isValid=false; }
  }
  class View { ribbon=new Node();title={node:new Node()}; }
  const cc={ Color, Graphics, Node, Sprite, UIOpacity:class {}, UITransform:class {}, Widget:class {},
    instantiate() { const root=new Node();roots.push(root);root.addComponent(View);root.addComponent(Sprite);return root; },
    Tween:{stopAllByTarget(target) { const tween=animations.find(a=>a.target===target);if(tween)tween.stopped=true; } },
    tween:target=>({target,to(duration,_values,options){this.duration=duration;this.update=options.onUpdate;return this;},
      call(callback) { this.done=callback;return this; },start() { animations.push(this); },
      step(time) { this.target.time=time;this.update(); } }),
  };
  const {HardLevelNotice}=load('hardLevelNotice',{cc,'../views/hardLevelNoticeView':{ColonyHardLevelNoticeView:View},
    '../colonyUtil':{ColonyUtil:{applyUiLayer(){}}}});
  const notice=new HardLevelNotice(), parent={isValid:true};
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
}
