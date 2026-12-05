import { _decorator, BlockInputEvents, Button, Color, EventTouch, Graphics, Label, Node, sys, tween, Tween, UITransform, Vec3, view, Widget } from 'cc';
import mk from 'mk';
import { ColonyProgressView } from '../../popups/progress/script/progressView';
import { observePopupMultiTouch, registerPopupTouchSources, resetPopupPress } from '../../popups/progress/script/popupView';
import { ColonyCommunityView } from '../../popups/progress/script/communityView';
import { ColonySettingsView } from '../../popups/settings/script/settingsView';
import { ColonyConfirmView } from '../../popups/confirm/script/confirmView';
import { ColonyShopView } from '../../popups/shop/script/shopView';
import { ColonySpeedView } from '../../popups/speed/script/speedView';
import { ColonyToolView } from '../../popups/tool/script/toolView';
import { ColonyResultSuccessView } from '../../popups/resultSuccess/script/resultSuccessView';
import { ColonyResultFailView } from '../../popups/resultFail/script/resultFailView';

const { ccclass, property } = _decorator;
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
  private readWallet: (() => { coins: number; diamonds: number } | null) | null = null;
  private coverPageProfiles: ((covered: boolean) => void) | null = null;
  private readonly switchHolds = new Set<object>();
  private restingPosition: Vec3 | null = null;
  private displayWanted = false;
  private animationEpoch = 0;
  private amountsMeasured = false;
  private unregisterTouchSources: (() => void) | null = null;
  private stopTouchObservation: (() => void) | null = null;
  private shopTouch: { button: Button; id: number } | null = null;

  public bind(owner: Node, readWallet: () => { coins: number; diamonds: number } | null, onShop: () => void,
    coverPageProfiles?: (covered: boolean) => void): void {
    if (!this.bars || !this.coins || !this.diamonds || !this.diamondButton || !this.plusButton) throw new Error('Currency overlay bindings are missing');
    this.popupOwner = owner; this.readWallet = readWallet;
    this.amountsMeasured = false;
    this.coverPageProfiles = coverPageProfiles ?? null;
    this.cancelShopTouch();
    this.unregisterTouchSources?.();
    this.unregisterTouchSources = registerPopupTouchSources(owner, [this.diamondButton.node, this.plusButton.node]);
    for (const button of [this.diamondButton, this.plusButton]) this.bindShopButton(owner, button, onShop);
    Tween.stopAllByTarget(this.bars);
    this.displayWanted = false;
    this.fitSafeArea();
    if (this.nicknameLabel && this.versionLabel) this.drawProfileBacking();
    view.off('canvas-resize', this.fitSafeArea, this);
    view.on('canvas-resize', this.fitSafeArea, this);
    this.bars.active = false;
    this.profileStrip!.active = false;
    this.coverPageProfiles?.(false);
  }

  private bindShopButton(owner: Node, button: Button, onShop: () => void): void {
    const node = button.node, bounds = node.getComponent(UITransform)!;
    button.transition = Button.Transition.COLOR;
    button.hoverColor = button.normalColor;
    button.pressedColor = new Color(224, 229, 242);
    button.disabledColor = button.normalColor;
    node.targetOff(this);
    const available = (): boolean => button.interactable && node.activeInHierarchy && this.displayWanted;
    const matches = (event: EventTouch): boolean =>
      this.shopTouch?.button === button && this.shopTouch.id === event.getID();
    const canActivate = (event: EventTouch): boolean => {
      const start = event.getStartLocation(), current = event.getLocation();
      return available() && bounds.hitTest(current, event.windowId)
        && Math.hypot(current.x - start.x, current.y - start.y) <= 10;
    };
    node.on(Node.EventType.TOUCH_START, (event: EventTouch) => {
      if (event.target !== node) return;
      this.cancelShopTouch();
      const id = event.getID();
      if (id === null || event.getAllTouches().length !== 1 || !canActivate(event)) {
        // Cocos Button can apply its own pressed state later in this dispatch.
        void Promise.resolve().then(() => {
          if (this.shopTouch?.button !== button) resetPopupPress(button);
        });
        return;
      }
      this.shopTouch = { button, id };
      // Capture only at modal surfaces that already participate in hit testing.
      const boundaries = owner.getComponentsInChildren(BlockInputEvents)
        .filter(blocker => blocker.enabledInHierarchy).map(blocker => blocker.node);
      this.stopTouchObservation = observePopupMultiTouch(owner, this, () => this.cancelShopTouch(), boundaries);
    }, this);
    node.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => {
      if (matches(event) && !canActivate(event)) this.cancelShopTouch();
    }, this);
    node.on(Node.EventType.TOUCH_CANCEL, (event: EventTouch) => {
      if (matches(event)) this.cancelShopTouch();
    }, this);
    node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
      if (!matches(event)) return;
      if (event.getAllTouches().length !== 0 || !canActivate(event)) {
        this.cancelShopTouch();
        return;
      }
      this.cancelShopTouch();
      onShop();
    }, this);
  }

  private cancelShopTouch(): void {
    this.stopTouchObservation?.();
    this.stopTouchObservation = null;
    const touch = this.shopTouch;
    this.shopTouch = null;
    if (touch) resetPopupPress(touch.button);
  }

  /** Align the interactive wallet and the profile strip to the device's safe area. */
  private fitSafeArea(): void {
    this.cancelShopTouch();
    const screenWidget = this.node.getComponent(Widget);
    const transform = this.node.getComponent(UITransform);
    const barsWidget = this.bars?.getComponent(Widget);
    const profileWidget = this.profileStrip?.getComponent(Widget);
    if (!screenWidget || !transform || !barsWidget || !profileWidget) throw new Error('Currency overlay layout bindings are missing');
    screenWidget.updateAlignment();
    const top = transform.convertToWorldSpaceAR(new Vec3(0, transform.height * (1 - transform.anchorY), 0)).y;
    const safeArea = sys.getSafeAreaRect(false);
    const origin = transform.convertToNodeSpaceAR(new Vec3(0, top, 0));
    const safe = transform.convertToNodeSpaceAR(new Vec3(0, Math.min(top, safeArea.y + safeArea.height), 0));
    const bars = this.bars!;
    const barsBounds = bars.getComponent(UITransform)!;
    const hit = this.diamondButton!.node.getComponent(UITransform)!;
    const barsTop = barsBounds.height * (1 - barsBounds.anchorY);
    const hitTop = hit.height * (1 - hit.anchorY);
    const scale = Math.abs(bars.scale.y);
    barsWidget.top = Math.ceil(Math.max(0, origin.y - safe.y) + 24 + (hitTop - barsTop) * scale);
    Tween.stopAllByTarget(this.bars!);
    this.animationEpoch++;
    barsWidget.enabled = true;
    barsWidget.updateAlignment();
    this.restingPosition = this.bars!.position.clone();
    // The name and version occupy the outer ends of the line below the visible capsules.
    profileWidget.top = barsWidget.top + (barsTop + hitTop) * scale + 8;
    profileWidget.updateAlignment();
    this.bars!.active = this.displayWanted;
    this.profileStrip!.active = this.displayWanted;
    this.setShopInteractable(this.displayWanted);
  }

  private drawProfileBacking(): void {
    const strip = this.profileStrip!;
    const graphics = strip.getComponent(Graphics) ?? strip.addComponent(Graphics);
    graphics.clear();
    graphics.fillColor = new Color(48, 35, 27);
    for (const label of [this.nicknameLabel!, this.versionLabel!]) {
      const { width, height, anchorX, anchorY } = label.node.getComponent(UITransform)!;
      const { x, y } = label.node.position;
      graphics.roundRect(x - width * anchorX - 8, y - height * anchorY, width + 16, height, 6);
    }
    graphics.fill();
  }

  private setShopInteractable(interactable: boolean): void {
    for (const button of [this.diamondButton, this.plusButton]) if (button) button.interactable = interactable;
  }

  public hasBusinessPopup(): boolean {
    const owner = this.popupOwner;
    if (!owner?.isValid) return false;
    return mk.uiManage.get().some(view => {
      let node: Node | null = view.node;
      while (node && node !== owner) node = node.parent;
      if (!node) return false;
      if (view instanceof ColonyProgressView) return view.countsAsBusinessPopup();
      return businessViews.some(type => view instanceof type);
    });
  }

  public setProfile(nickname: string, version: string): void {
    if (!this.nicknameLabel || !this.versionLabel) throw new Error('Popup profile strip bindings are missing');
    this.nicknameLabel.string = nickname; this.versionLabel.string = `v${version}`;
  }

  /** Only an already-open business popup can retain its display across a routed replacement. */
  public holdDuringSwitch(): () => void {
    this.cancelShopTouch();
    const token = {};
    if (this.hasBusinessPopup()) this.switchHolds.add(token);
    return () => { this.switchHolds.delete(token); };
  }

  protected lateUpdate(): void {
    if (!this.bars || !this.readWallet) return;
    const wallet = this.readWallet();
    const visible = Boolean(wallet && (this.hasBusinessPopup() || this.switchHolds.size));
    if (visible !== this.displayWanted) {
      if (!visible) this.cancelShopTouch();
      this.displayWanted = visible;
      const epoch = ++this.animationEpoch;
      Tween.stopAllByTarget(this.bars);
      const end = this.restingPosition!;
      const barsWidget = this.bars.getComponent(Widget)!;
      // Keep rendering through retraction; stale completion cannot hide a reopened popup.
      barsWidget.enabled = false;
      this.setShopInteractable(false);
      if (visible) {
        if (!this.bars.active) this.bars.setPosition(end.x, end.y + 100, end.z);
        this.bars.active = true;
        tween(this.bars).to(0.32, { position: end.clone() }, { easing: 'quadOut' })
          .call(() => {
            if (epoch !== this.animationEpoch || !barsWidget.isValid) return;
            barsWidget.enabled = true;
            this.setShopInteractable(true);
          }).start();
      } else {
        tween(this.bars).to(0.32, { position: new Vec3(end.x, end.y + 100, end.z) }, { easing: 'quadIn' })
          .call(() => {
            if (epoch !== this.animationEpoch || !this.bars?.isValid) return;
            this.bars.active = false; this.bars.setPosition(end);
            if (barsWidget.isValid) barsWidget.enabled = true;
            if (this.profileStrip) this.profileStrip.active = false;
          }).start();
      }
    }
    if (this.profileStrip) this.profileStrip.active = this.bars.active;
    // The page's pair stays hidden until the foreground strip finishes retracting.
    this.coverPageProfiles?.(Boolean(this.profileStrip?.active));
    if (!this.bars.active || !wallet) return;
    const coins = String(wallet.coins);
    const diamonds = String(wallet.diamonds);
    if (!this.amountsMeasured || this.coins!.string !== coins || this.diamonds!.string !== diamonds) {
      this.coins!.string = coins;
      this.diamonds!.string = diamonds;
      this.fitAmounts();
      this.amountsMeasured = true;
    }
  }

  private fitAmounts(): void {
    const coins = this.coins!;
    const diamonds = this.diamonds!;
    const coinCapsule = coins.node?.parent;
    const diamondCapsule = diamonds.node?.parent;
    if (!coinCapsule || !diamondCapsule) return;
    for (const label of [coins, diamonds]) {
      label.overflow = Label.Overflow.NONE;
      label.updateRenderData(true);
    }
    const coinSlot = Math.max(195, coins.node.getComponent(UITransform)!.width);
    const diamondSlot = Math.max(195, diamonds.node.getComponent(UITransform)!.width);
    const coinWidth = coinSlot + 118;
    const diamondWidth = diamondSlot + 189;
    const capsuleGap = 28;
    coinCapsule.getComponent(UITransform)!.width = coinWidth;
    diamondCapsule.getComponent(UITransform)!.width = diamondWidth;
    const diamondHit = this.diamondButton!.node;
    diamondHit.getComponent(UITransform)!.width = diamondWidth;
    coinCapsule.setPosition(-(diamondWidth + capsuleGap) / 2, 0);
    diamondHit.setPosition((coinWidth + capsuleGap) / 2, 0);
    coinCapsule.getChildByName('WalletCoinIcon')!.setPosition(-coinWidth / 2 + 46, 3);
    diamondCapsule.getChildByName('WalletDiamondIcon')!.setPosition(-diamondWidth / 2 + 46, 3);
    coins.node.setPosition(-coinWidth / 2 + 96 + coinSlot / 2, 0);
    diamonds.node.setPosition(-diamondWidth / 2 + 104 + diamondSlot / 2, 0);
    this.plusButton!.node.setPosition(diamondWidth / 2 - 43, 0);
  }

  protected onDestroy(): void {
    this.animationEpoch++;
    this.cancelShopTouch();
    view.off('canvas-resize', this.fitSafeArea, this);
    if (this.bars?.isValid) Tween.stopAllByTarget(this.bars);
    this.readWallet = null; this.popupOwner = null; this.switchHolds.clear();
    this.unregisterTouchSources?.();
    this.unregisterTouchSources = null;
    this.coverPageProfiles?.(false); this.coverPageProfiles = null;
    for (const button of [this.diamondButton, this.plusButton]) if (button?.node?.isValid) button.node.targetOff(this);
  }
}
