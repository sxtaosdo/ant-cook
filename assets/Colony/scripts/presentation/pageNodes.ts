import { instantiate, Node, Prefab, sys, UITransform, view, Widget } from 'cc';
import mk from 'mk';
import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import { ColonyUtil } from '../colonyUtil';
import { ColonyBoardView } from '../views/boardView';
import { ColonySlotView } from '../views/slotView';
import { ColonyHudView } from '../views/hudView';
import { ColonyToolBarView } from '../views/toolBarView';
import { ColonyLoadingView } from '../views/loadingView';
import { ColonyConstructionView } from '../views/constructionView';

/** The actual page owns its prefab lease, including late-load cancellation. */
export async function mountPage(session: ColonySceneBootstrap, page: 'loading' | 'playRoot' | 'construction', current: () => boolean): Promise<Node | null> {
  const prefab = await mk.asset.get(`db://assets/Colony/ui/${page}.prefab`, Prefab, null);
  if (session.destroyed || !session.node.isValid || !current()) {
    if (prefab) await mk.Release.release(prefab);
    return null;
  }
  if (!prefab) throw new Error(`页面加载失败：${page}`);
  let node: Node;
  try { node = instantiate(prefab); } catch (cause) { await mk.Release.release(prefab); throw cause; }
  mk.Release.followRelease(node, prefab);
  ColonyUtil.applyUiLayer(node);
  node.active = true; node.parent = session.node;
  node.setSiblingIndex(session.popupRoot!.getSiblingIndex());
  if (page === 'playRoot') {
    session.playRoot = node;
    session.boardView = node.getComponentInChildren(ColonyBoardView);
    session.slotView = node.getComponentInChildren(ColonySlotView);
    session.hudView = node.getComponentInChildren(ColonyHudView);
    session.toolBarView = node.getComponentInChildren(ColonyToolBarView);
    session.stackRoot = node.getChildByName('StackRoot');
    session.transportRoot = node.getChildByName('TransportRoot');
    if (!session.boardView || !session.slotView || !session.hudView || !session.toolBarView || !session.stackRoot || !session.transportRoot) {
      unmountPlay(session); throw new Error('PlayRoot Prefab 缺少页面绑定');
    }
  } else if (page === 'loading') {
    const view = node.getComponent(ColonyLoadingView);
    if (!view) { node.destroy(); throw new Error('Loading Prefab 缺少页面绑定'); }
    session.loadingView = view;
  } else {
    const view = node.getComponent(ColonyConstructionView);
    if (!view) { node.destroy(); throw new Error('Construction Prefab 缺少页面绑定'); }
    session.constructionView = view;
  }
  return node;
}

export function unmountPlay(session: ColonySceneBootstrap): void {
  session.playRoot?.destroy(); session.playRoot = null;
  session.boardView = null; session.slotView = null; session.hudView = null;
  session.toolBarView = null; session.stackRoot = null; session.transportRoot = null;
}

export function layoutPlay(session: ColonySceneBootstrap): void {
  const { width, height } = view.getVisibleSize();
  const origin = view.getVisibleOrigin();
  const safe = sys.getSafeAreaRect(false);
  const leftInset = Math.max(0, safe.x - origin.x);
  const rightInset = Math.max(0, origin.x + width - safe.x - safe.width);
  const bottom = -height / 2 + Math.max(0, safe.y - origin.y);
  const top = height / 2 - Math.max(0, origin.y + height - safe.y - safe.height);
  const extra = Math.max(0, (height - 1334) / 2);
  const move = (node: Node, y: number): void => {
    const widget = node.getComponent(Widget);
    if (widget?.isAlignVerticalCenter) widget.verticalCenter = y;
    node.setPosition(node.position.x, y, node.position.z);
  };
  const compact = Math.min(40, Math.max(0, 1600 - height) * 0.47);
  const slotCompact = Math.min(70, Math.max(0, 1600 - height) * 0.82);
  const short = Math.max(0, Math.min(1, (1180 - height) / 180));
  const tall = Math.min(1, extra / 125);
  const queueScale = 1 - 0.04 * (1 - tall) - 0.33 * short;
  // Fit from the safe bottom up: dock, three resting queue rows, then the rack.
  const dockY = Math.max(-575 - extra, bottom + 77);
  const queueY = Math.max(-270 - extra - compact + 14 * tall + 10 * short, dockY + 50 + 258 * queueScale);
  const slotY = Math.max(-147 - extra - slotCompact + 26 * tall, queueY + 50 * queueScale + 55);
  move(session.toolBarView!.node, dockY);
  move(session.stackRoot!, queueY);
  session.stackRoot!.setScale(queueScale, queueScale, 1);
  move(session.slotView!.node, slotY);

  // Reserve a real delivery lane even on short screens. Shrink the board uniformly
  // only when the available height or width is tighter than the normal frame.
  const board = session.boardView!;
  const frame = board.node.getChildByName('BoardFrame')!.getComponent(UITransform)!;
  const receiverScale = 0.64 + 0.21 * Math.max(0, Math.min(1, (height - 1000) / 420));
  const receiverHalfHeight = 32 * receiverScale;
  const closestMouth = slotY + 50 + receiverHalfHeight;
  const boardBottom = closestMouth + receiverHalfHeight + 5;
  // Keep the combo badge and speed clock in the header lane, never on the rim.
  const boardTop = top - 178;
  const horizontalRoom = width - 2 * Math.max(leftInset, rightInset) - 32;
  const scale = Math.max(0, Math.min(1.055, horizontalRoom / frame.width, (boardTop - boardBottom) / frame.height));
  const halfHeight = frame.height * scale / 2;
  const center = Math.max(boardBottom + halfHeight, Math.min(116 + extra, boardTop - halfHeight));
  const mouthY = Math.max(closestMouth, center - halfHeight - 46);
  move(board.node, center - 30);
  board.setBoardVerticalOffset(30, scale);
  board.setPlayScaleAndReceiver(scale, mouthY - board.node.position.y, receiverScale);
  move(session.hudView!.node, 555 + extra);
  session.hudView!.fitSafeArea();
}
