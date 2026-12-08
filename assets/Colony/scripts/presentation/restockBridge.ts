import { Node, Sprite, UITransform } from 'cc';

export interface RestockBridge { readonly node: Node; release(): void }

/** Keeps only inert scenery sprites on screen while the old page lease is released and the next is prepared. */
export function keepStallVisible(parent: Node, aheadOf: Node, scenery: readonly (Node | null | undefined)[]): RestockBridge {
  const bridge = new Node('RestockBridge');
  bridge.layer = parent.layer;
  bridge.parent = parent;
  bridge.setSiblingIndex(aheadOf.getSiblingIndex());
  const frames: NonNullable<Sprite['spriteFrame']>[] = [];
  for (const source of scenery) {
    const art = source?.getComponent(Sprite), transform = source?.getComponent(UITransform);
    if (!source?.activeInHierarchy || !art?.enabled || !art.spriteFrame || !transform) continue;
    const node = new Node(`Restock-${source.name}`);
    node.layer = source.layer;
    node.parent = bridge;
    node.setWorldPosition(source.worldPosition);
    node.setWorldRotation(source.worldRotation);
    node.setWorldScale(source.worldScale);
    const box = node.addComponent(UITransform);
    box.setContentSize(transform.contentSize);
    box.setAnchorPoint(transform.anchorPoint);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.type = art.type; sprite.trim = art.trim; sprite.color = art.color;
    const frame = art.spriteFrame;
    frame.addRef();
    frames.push(frame);
    sprite.spriteFrame = frame;
  }
  let released = false;
  return { node: bridge, release() {
    if (released) return;
    released = true;
    if (bridge.isValid) { bridge.active = false; bridge.destroy(); }
    for (const frame of frames.splice(0)) if (frame.isValid) frame.decRef();
  } };
}
