import { instantiate, Prefab, Sprite, SpriteFrame } from 'cc';
import mk from 'mk';
import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import { ColonyUtil } from '../colonyUtil';
import { ColonyCurrencyOverlayView } from '../views/currencyOverlayView';
import { ProgressPresentation } from './progressPresentation';
import { COLONY_BUILD_VERSION } from '../application/buildInfo';

export async function mountCurrencyOverlay(session: ColonySceneBootstrap): Promise<void> {
  if (session.currencyView) return;
  const prefab = await mk.asset.get('db://assets/Colony/ui/currencyOverlay.prefab', Prefab, null);
  if (!prefab) throw new Error('货币栏资源未加载');
  if (session.destroyed) { await mk.Release.release(prefab); return; }
  let node;
  try { node = instantiate(prefab); } catch (cause) { await mk.Release.release(prefab); throw cause; }
  mk.Release.followRelease(node, prefab);
  ColonyUtil.applyUiLayer(node);
  const overlay = node.getComponent(ColonyCurrencyOverlayView);
  if (!overlay) { node.destroy(); throw new Error('货币栏 Prefab 缺少绑定'); }
  try {
    const canvas = session.node.parent;
    if (!canvas?.isValid) throw new Error('货币栏 Canvas 未就绪');
    node.parent = canvas;
    node.setPosition(0, 0, 0);
    if (overlay.coins) {
      await prepareReceiptCoinArt(overlay);
      if (session.destroyed || !node.isValid) { if (node.isValid) node.destroy(); return; }
    }
    overlay.bind(session.popupRoot!, () => {
      const progress = session.progress;
      return !session.destroyed && progress ? { owner: progress, ...progress.wallet() } : null;
    }, () => { void ProgressPresentation.open(session, 'shop'); }, covered => {
        if (session.destroyed) return;
        session.hudView?.setProfileVisible(!covered);
        session.homeView?.setHeaderVisible(!covered);
      }, () => {
        if (session.destroyed || session.settings?.snapshot().soundEnabled === false) return;
        const cue = session.audioUnits.get('wallet-change');
        if (cue) void mk.audio.play(cue, { volumeNum: 0.4 }).catch(cause => console.warn('Wallet feedback unavailable', cause));
      });
    const profile = session.profile?.snapshot();
    if (profile) overlay.setProfile(profile.nickname, COLONY_BUILD_VERSION);
    session.currencyView = overlay;
  } catch (cause) { node.destroy(); throw cause; }
}

/** Recombine the original capsule as two sprites so only the receiving coin can move. */
async function prepareReceiptCoinArt(overlay: ColonyCurrencyOverlayView): Promise<void> {
  const capsule = overlay.coins?.node.parent?.getComponent(Sprite);
  const icon = capsule && overlay.coinFlightTarget();
  if (!capsule || !icon) return;
  try {
    const [plateFrame, coinFrame] = await Promise.all(['plate', 'coin'].map(part =>
      mk.asset.get(`db://assets/Colony/art/toy-market/home/wallet-receipt-${part}.png`, SpriteFrame, overlay.node)));
    if (!plateFrame || !coinFrame || !capsule.isValid || !icon.isValid || !overlay.node?.isValid) return;
    capsule.spriteFrame = plateFrame;
    icon.sizeMode = Sprite.SizeMode.CUSTOM;
    icon.trim = false;
    icon.spriteFrame = coinFrame;
    icon.enabled = true;
  } catch (cause) {
    // Keep the serialized wallet intact and use its original flight anchor.
    if (overlay.node?.isValid) console.warn('Receipt coin art unavailable', cause);
  }
}
