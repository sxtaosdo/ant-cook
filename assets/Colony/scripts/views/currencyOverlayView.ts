import { _decorator, Button, Label, Node, Sprite, sys, tween, Tween, UITransform, Vec3, view, Widget } from 'cc';
import mk from 'mk';
import { ColonyProgressView } from '../../popups/progress/script/progressView';
import { ColonyCommunityView } from '../../popups/progress/script/communityView';
import { ColonySettingsView } from '../../popups/settings/script/settingsView';
import { ColonyConfirmView } from '../../popups/confirm/script/confirmView';
import { ColonyShopView } from '../../popups/shop/script/shopView';
import { ColonySpeedView } from '../../popups/speed/script/speedView';
import { ColonyToolView } from '../../popups/tool/script/toolView';
import { ColonyResultSuccessView } from '../../popups/resultSuccess/script/resultSuccessView';
import { ColonyResultFailView } from '../../popups/resultFail/script/resultFailView';
import { RollingNumber } from '../presentation/rollingNumber';
import { MARKET_PROFILE_TOP, MARKET_WALLET_TOP } from '../presentation/marketSkin';
import { ColonyPopupMotion, POPUP_MOTION_SECONDS } from '../presentation/popupMotion';
import { fitPopupWallet } from '../presentation/marketWallet';

const { ccclass, property } = _decorator;
interface WalletReadout { readonly coins: number; readonly diamonds: number; readonly owner?: object }
const businessViews = [ColonyCommunityView, ColonySettingsView, ColonyConfirmView, ColonyShopView, ColonySpeedView,
  ColonyToolView, ColonyResultSuccessView, ColonyResultFailView];

/** Ant-owned projection of the actual MK popup stack and the current Ant wallet. */
@ccclass('ColonyCurrencyOverlayView')
export class ColonyCurrencyOverlayView extends mk.StaticViewBase {
  @property(Node) public bars: Node | null = null;
  @property(Label) public coins: Label | null = null;
  @property(Label) public diamonds: Label | null = null;
  @property(Button) public diamondButton: Button | null = null;
  @property(Button) public plusButton: Button | null = null;
  @property(Node) public profileStrip: Node | null = null;
  @property(Label) public nicknameLabel: Label | null = null;
  @property(Label) public versionLabel: Label | null = null;
  private popupOwner: Node | null = null;
  private readWallet: (() => WalletReadout | null) | null = null;
  private lastWallet: WalletReadout | null = null;
  private onWalletChanged: (() => void) | null = null;
  private coverPageProfiles: ((covered: boolean) => void) | null = null;
  private readonly switchHolds = new Set<object>();
  private readonly heldRewards = new Set<{ amount: number; currency: 'coins' | 'diamonds'; owner: WalletReadout['owner'] }>();
  private restingPosition: Vec3 | null = null;
  private offscreenPosition: Vec3 | null = null;
  private displayWanted = false;
  private animationEpoch = 0;

  public bind(owner: Node, readWallet: () => WalletReadout | null, onShop: () => void,
    coverPageProfiles?: (covered: boolean) => void, onWalletChanged?: () => void): void {
    if (!this.bars || !this.coins || !this.diamonds || !this.diamondButton || !this.plusButton) throw new Error('Currency overlay bindings are missing');
    this.popupOwner = owner; this.readWallet = readWallet;
    this.lastWallet = readWallet();
    this.heldRewards.clear();
    this.onWalletChanged = onWalletChanged ?? null;
    this.coverPageProfiles = coverPageProfiles ?? null;
    for (const button of [this.diamondButton, this.plusButton]) {
      button.node.targetOff(this); button.node.on(Button.EventType.CLICK, onShop, this);
    }
    Tween.stopAllByTarget(this.bars);
    this.displayWanted = false;
    this.fitSafeArea();
    for (const event of ['canvas-resize', 'design-resolution-changed']) {
      view.off(event, this.fitSafeArea, this);
      view.on(event, this.fitSafeArea, this);
    }
    this.bars.active = false;
    this.profileStrip!.active = false;
    this.coverPageProfiles?.(false);
  }

  private fitSafeArea(): void {
    this.animationEpoch++;
    Tween.stopAllByTarget(this.bars!);
    this.alignHeader();
    this.bars!.active = this.displayWanted;
    this.profileStrip!.active = this.displayWanted;
  }

  /** Saved Widgets own screen placement; read the live Canvas before a new entrance. */
  private alignHeader(): void {
    const screenWidget = this.node.getComponent(Widget);
    const transform = this.node.getComponent(UITransform);
    const barsWidget = this.bars?.getComponent(Widget);
    const barsSize = this.bars?.getComponent(UITransform);
    const profileWidget = this.profileStrip?.getComponent(Widget);
    if (!screenWidget || !transform || !barsWidget || !barsSize || !profileWidget) throw new Error('Currency overlay layout bindings are missing');
    screenWidget.updateAlignment();
    const canvasTop = transform.height * (1 - transform.anchorY);
    const top = transform.convertToWorldSpaceAR(new Vec3(0, canvasTop, 0)).y;
    const safeArea = sys.getSafeAreaRect(false);
    const origin = transform.convertToNodeSpaceAR(new Vec3(0, top, 0));
    const safe = transform.convertToNodeSpaceAR(new Vec3(0, Math.min(top, safeArea.y + safeArea.height), 0));
    const safeInset = Math.max(0, origin.y - safe.y);
    fitPopupWallet(this.bars!, this.coins!, this.diamonds!, this.plusButton!.node);
    barsWidget.top = safeInset + MARKET_WALLET_TOP;
    barsWidget.enabled = true;
    barsWidget.updateAlignment();
    const rest = this.restingPosition = this.bars!.position.clone();
    // Put the bottom edge above the real viewport, not merely above the resting row or safe area.
    this.offscreenPosition = new Vec3(rest.x, canvasTop + barsSize.height * barsSize.anchorY * this.bars!.scale.y + 2, rest.z);
    profileWidget.top = safeInset + MARKET_PROFILE_TOP;
    profileWidget.updateAlignment();
  }

  public hasBusinessPopup(): boolean {
    return this.ownsPopup(view => view instanceof ColonyProgressView ? view.countsAsBusinessPopup()
      : businessViews.some(type => view instanceof type), true);
  }

  public hasSettlementPopup(): boolean {
    return this.ownsPopup(view => view instanceof ColonyResultSuccessView || view instanceof ColonyResultFailView);
  }

  private ownsPopup(matches: (view: ReturnType<typeof mk.uiManage.get>[number]) => boolean, skipExiting = false): boolean {
    const owner = this.popupOwner;
    if (!owner?.isValid) return false;
    return mk.uiManage.get().some(view => {
      let node: Node | null = view.node;
      while (node && node !== owner) node = node.parent;
      return Boolean(node) && matches(view) && !(skipExiting && view.node?.getComponent?.(ColonyPopupMotion)?.exiting);
    });
  }

  public setProfile(nickname: string, version: string): void {
    if (!this.nicknameLabel || !this.versionLabel) throw new Error('Popup profile strip bindings are missing');
    this.nicknameLabel.string = nickname; this.versionLabel.string = `v${version}`;
  }

  /** Only an already-open business popup can retain its display across a routed replacement. */
  public holdDuringSwitch(): () => void {
    const token = {};
    if (this.hasBusinessPopup()) this.switchHolds.add(token);
    return () => { this.switchHolds.delete(token); };
  }

  public coinFlightTarget(): Sprite | null {
    return this.coins?.node.parent?.getChildByName('WalletCoinIcon')?.getComponent(Sprite) ?? null;
  }

  public diamondFlightTarget(): Node | null {
    return this.diamonds?.node.parent?.getChildByName('WalletDiamondAnchor') ?? null;
  }

  public holdCoinsUntilArrival(amount: number): (silent?: boolean) => void { return this.holdRewardUntilArrival('coins', amount); }

  /** Only the label is held back; the actual save is already committed. */
  public holdRewardUntilArrival(currency: 'coins' | 'diamonds', amount: number): (silent?: boolean) => void {
    const hold = { amount, currency, owner: this.readWallet?.()?.owner };
    this.heldRewards.add(hold);
    this.refreshRewardAmounts();
    return (silent = false) => {
      const wallet = this.readWallet?.(), baseline = this.lastWallet;
      const before = wallet ? this.visibleAmount(wallet, currency) : 0;
      if (!this.heldRewards.delete(hold)) return;
      // Ignore only this hold's visible delta; purchases still get their ordinary cue.
      if (silent && wallet && baseline && wallet.owner === baseline.owner) this.lastWallet = { ...baseline, [currency]: baseline[currency] + this.visibleAmount(wallet, currency) - before };
      this.refreshRewardAmounts(wallet);
    };
  }

  private visibleAmount(wallet: WalletReadout, currency: 'coins' | 'diamonds'): number {
    let withheld = 0;
    for (const hold of this.heldRewards) if (hold.owner === wallet.owner && hold.currency === currency) withheld += hold.amount;
    return Math.max(0, wallet[currency] - withheld);
  }

  private refreshRewardAmounts(wallet = this.readWallet?.()): void {
    if (wallet && this.coins?.isValid) RollingNumber.write(this.coins, this.visibleAmount(wallet, 'coins'));
    if (wallet && this.diamonds?.isValid) RollingNumber.write(this.diamonds, this.visibleAmount(wallet, 'diamonds'));
  }

  protected lateUpdate(): void {
    if (!this.bars || !this.readWallet) return;
    const wallet = this.readWallet();
    const before = this.lastWallet;
    // One cue for a wallet update, regardless of which page owns the visible readout.
    // Saving receipt coins does not sound early: the comparison uses the same hold as the label.
    const after = this.lastWallet = wallet && { ...wallet, coins: this.visibleAmount(wallet, 'coins'), diamonds: this.visibleAmount(wallet, 'diamonds') };
    if (after && before && before.owner === after.owner && (before.coins !== after.coins || before.diamonds !== after.diamonds)) {
      this.onWalletChanged?.();
    }
    const visible = Boolean(wallet && (this.hasBusinessPopup() || this.switchHolds.size));
    if (visible !== this.displayWanted) {
      this.displayWanted = visible;
      const epoch = ++this.animationEpoch;
      Tween.stopAllByTarget(this.bars);
      const wasActive = this.bars.active;
      const drawnPosition = this.bars.position.clone();
      if (visible) this.alignHeader();
      const end = this.restingPosition!, outside = this.offscreenPosition!;
      const barsWidget = this.bars.getComponent(Widget)!;
      // Keep rendering through retraction; stale completion cannot hide a reopened popup.
      barsWidget.enabled = false;
      if (visible) {
        if (wasActive) this.bars.setPosition(drawnPosition);
        else this.bars.setPosition(outside);
        this.bars.active = true;
        tween(this.bars).to(POPUP_MOTION_SECONDS, { position: end.clone() }, { easing: 'quadOut' })
          .call(() => { if (epoch === this.animationEpoch && barsWidget.isValid) this.alignHeader(); }).start();
      } else {
        tween(this.bars).to(POPUP_MOTION_SECONDS, { position: outside.clone() }, { easing: 'quadOut' })
          .call(() => {
            if (epoch !== this.animationEpoch || !this.bars?.isValid) return;
            this.bars.active = false; this.bars.setPosition(end);
            if (barsWidget.isValid) barsWidget.enabled = true;
            if (this.profileStrip) this.profileStrip.active = false;
          }).start();
      }
    }
    // A receipt cannot be paused or replaced by the shop without changing settlement ownership.
    // Leave its two balances visible, but do not offer an overlapping shop action.
    const canShop = !this.hasSettlementPopup();
    if (this.plusButton) this.plusButton.node.active = canShop;
    for (const button of [this.diamondButton, this.plusButton]) if (button) button.interactable = visible && canShop;
    if (this.profileStrip) this.profileStrip.active = this.bars.active;
    // The page's pair stays hidden until the foreground strip finishes retracting.
    this.coverPageProfiles?.(Boolean(this.profileStrip?.active));
    if (!this.bars.active || !wallet) return;
    this.refreshRewardAmounts(wallet);
  }

  protected onDestroy(): void {
    this.animationEpoch++;
    view.off('canvas-resize', this.fitSafeArea, this);
    view.off('design-resolution-changed', this.fitSafeArea, this);
    if (this.bars?.isValid) Tween.stopAllByTarget(this.bars);
    this.heldRewards.clear();
    this.readWallet = null; this.lastWallet = null; this.onWalletChanged = null;
    this.popupOwner = null; this.switchHolds.clear();
    this.coverPageProfiles?.(false); this.coverPageProfiles = null;
    for (const button of [this.diamondButton, this.plusButton]) if (button?.node?.isValid) button.node.targetOff(this);
  }
}
