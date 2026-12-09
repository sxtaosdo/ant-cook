import { Graphics, Node, Sprite, UIOpacity, UITransform } from 'cc';

export interface RestockBridge { readonly node: Node; release(): void }

export type RestockGraphics = { source: Node; paint(art: Graphics): void };

/** Only inert scenery under the incoming page; never copy buttons, labels or active tokens. */
export function keepStallVisible(parent: Node, aheadOf: Node, scenery: readonly (Node | RestockGraphics | null | undefined)[]): RestockBridge {
  const bridge = new Node('RestockBridge');
  bridge.layer = parent.layer;
  bridge.parent = parent;
  bridge.setSiblingIndex(aheadOf.getSiblingIndex());
  const frames: NonNullable<Sprite['spriteFrame']>[] = [];
  for (const item of scenery) {
    if (!item) continue;
    const vector = 'paint' in item ? item : null;
    const source = vector?.source ?? item as Node;
    const art = vector ? null : source.getComponent(Sprite), transform = source.getComponent(UITransform);
    if (!source.activeInHierarchy || !transform || (!vector && (!art?.enabled || !art.spriteFrame))) continue;
    const node = new Node(`Restock-${source.name}`);
    node.layer = source.layer;
    node.parent = bridge;
    node.setWorldPosition(source.worldPosition);
    node.setWorldRotation(source.worldRotation);
    node.setWorldScale(source.worldScale);
    const box = node.addComponent(UITransform);
    box.setContentSize(transform.contentSize);
    box.setAnchorPoint(transform.anchorPoint);
    if (vector) {
      const opacity = source.getComponent(UIOpacity);
      if (opacity) node.addComponent(UIOpacity).opacity = opacity.opacity;
      vector.paint(node.addComponent(Graphics));
      continue;
    }
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.type = art!.type; sprite.trim = art!.trim; sprite.color = art!.color;
    const frame = art!.spriteFrame!;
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
