import { _decorator, Component, instantiate, Node, Prefab, Sprite, UITransform } from 'cc';
import type { DeliveryKind } from '../../application/levelPresentationConfig';
import { BeltReceiver, CartReceiver, HoleReceiver, type DeliveryReceiver } from './receivers';

const { ccclass, property } = _decorator;

/** The prefab owns its mouth and moving art; the host supplies only the board-space anchor. */
@ccclass('ColonyDeliveryStationView')
export class ColonyDeliveryStationView extends Component {
  @property public kind: string = 'hole';
  private receiver: DeliveryReceiver | null = null;
  public createReceiver(): DeliveryReceiver {
    const mouth = this.node.getChildByName('Mouth'), art = this.node.getChildByName('Visual');
    if (!mouth || !art) throw new Error('Delivery prefab requires Mouth and Visual nodes');
    const approach = this.node.getChildByName('Approach') ?? undefined, exit = this.node.getChildByName('WorkerExit') ?? undefined;
    return this.receiver ??= this.kind === 'cart' ? new CartReceiver(this.node, mouth, art, approach, exit)
      : this.kind === 'belt' ? new BeltReceiver(this.node, mouth, art, approach, exit) : new HoleReceiver(this.node, mouth, art);
  }
  protected onDestroy(): void { this.receiver?.dispose(); }
}

/** Isolate serialization from gameplay. The original hole remains the missing-asset fallback. */
export function mountDeliveryStation(anchor: Node, prefab: Prefab | undefined, kind: DeliveryKind): { receiver: DeliveryReceiver; release: () => void } {
  const legacy = anchor.getComponent(Sprite), restore = legacy?.enabled ?? false;
  if (prefab) {
    const station = instantiate(prefab);
    const view = station.getComponent(ColonyDeliveryStationView);
    if (view?.kind === kind) {
      station.name = 'DeliveryStation'; station.parent = anchor; station.setPosition(0, 0, 0);
      for (const node of [station, ...station.children]) node.layer = anchor.layer;
      try {
        const receiver = view.createReceiver();
        if (legacy) legacy.enabled = false;
        return { receiver, release: () => {
          receiver.dispose();
          if (station.isValid) { station.active = false; station.destroy(); }
          if (legacy?.isValid) legacy.enabled = restore;
        } };
      } catch (cause) { console.warn('Invalid delivery prefab, keeping the existing hole', cause); }
    }
    station.destroy();
  }
  const art = new Node('HoleFeedback'); art.layer = anchor.layer; art.parent = anchor;
  art.addComponent(UITransform).setContentSize(130, 64);
  const receiver = new HoleReceiver(anchor, anchor, art);
  return { receiver, release: () => { receiver.dispose(); if (art.isValid) art.destroy(); } };
}
