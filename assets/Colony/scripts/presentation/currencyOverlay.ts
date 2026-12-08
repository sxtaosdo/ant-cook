import { instantiate, Prefab } from 'cc';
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
    overlay.bind(session.popupRoot!, () => {
      const progress = session.progress;
      return !session.destroyed && progress ? { owner: progress, ...progress.wallet() } : null;
    }, () => { void ProgressPresentation.open(session, 'shop'); }, covered => {
        if (session.destroyed) return;
        session.hudView?.setProfileVisible(!covered);
      }, () => !session.playRoot?.activeInHierarchy && !(session.navigating && session.round), () => {
        if (session.destroyed || session.settings?.snapshot().soundEnabled === false) return;
        const cue = session.audioUnits.get('wallet-change');
        if (cue) void mk.audio.play(cue, { volumeNum: 0.4 }).catch(cause => console.warn('Wallet feedback unavailable', cause));
      });
    const profile = session.profile?.snapshot();
    if (profile) overlay.setProfile(profile.nickname, COLONY_BUILD_VERSION);
    session.currencyView = overlay;
  } catch (cause) { node.destroy(); throw cause; }
}
