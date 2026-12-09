import { _decorator, Label, Node, UITransform, view, Widget } from 'cc';
import { ColonyPopupView } from './popupView';
import { MARKET_INK, skinMarketNode, fitMarketDialog, skinMarketClose, skinMarketDialog, skinMarketNotice } from '../../../scripts/presentation/marketSkin';
import { layoutMarketTabs } from '../../../scripts/presentation/marketTabs';
const { ccclass, property } = _decorator;

@ccclass('ColonyCommunityView')
export class ColonyCommunityView extends ColonyPopupView {
  @property(UITransform) public panel: UITransform | null = null;
  @property(Node) public contentRoot: Node | null = null;
  @property(Node) public leaderboardTab: Node | null = null;
  @property(Node) public socialTab: Node | null = null;
  @property(Node) public closeButton: Node | null = null;
  @property(Node) public loadingRoot: Node | null = null;
  @property(Label) public loadingLabel: Label | null = null;
  @property(Node) public retryButton: Node | null = null;
  @property(Label) public feedbackLabel: Label | null = null;
  private loading = false;
  private failure = '';

  public contentParent(): Node {
    if (!this.contentRoot?.isValid) throw new Error('Community content mount is missing');
    return this.contentRoot;
  }
  public setContentState(loading: boolean, failure = ''): void {
    this.loading = loading; this.failure = failure;
    if (this.isAvailable()) this.render();
  }
  protected prepareOpen(): void {
    view.on('design-resolution-changed', this.render, this);
  }
  public close(): void { view.off('design-resolution-changed', this.render, this); super.close(); }
  protected onDisable(): void { view.off('design-resolution-changed', this.render, this); super.onDisable(); }
  protected onDestroy(): void { view.off('design-resolution-changed', this.render, this); super.onDestroy(); }

  public render(): void {
    if (!this.panel || !this.contentRoot || !this.leaderboardTab || !this.socialTab || !this.closeButton
      || !this.loadingRoot || !this.loadingLabel || !this.retryButton || !this.feedbackLabel) throw new Error('Community shell binding is missing');
    this.panel.height = Math.min(1150, view.getVisibleSize().height - 116);
    skinMarketDialog(this.panel.node);
    fitMarketDialog(this.panel.node);
    skinMarketClose(this.closeButton, this.panel.width, this.panel.height);
    for (const content of [this.contentRoot, this.loadingRoot]) {
      const layout = content.getComponent(Widget)!;
      layout.top = 126; layout.bottom = this._model.feedback ? 59 : 24;
      layout.updateAlignment();
    }
    const social = this._model.page.layout === 'social';
    const panel = this.panel.node;
    let tabs = panel.getChildByName('CommunityTabs');
    if (!tabs) {
      tabs = new Node('CommunityTabs'); tabs.layer = panel.layer; tabs.parent = panel;
      tabs.addComponent(UITransform);
      for (const tab of [this.leaderboardTab, this.socialTab]) {
        const widget = tab.getComponent(Widget);
        if (widget) widget.enabled = false;
        tab.parent = tabs;
      }
    }
    tabs.setPosition(-34, this.panel.height / 2 - 61);
    layoutMarketTabs(tabs, 520, [
      { node: this.leaderboardTab, title: '排行榜', icon: 'leaderboard', selected: !social },
      { node: this.socialTab, title: '伙伴', icon: 'social', selected: social },
    ]);
    this.bind(this.leaderboardTab, true, () => this.event.emit('action', 'community-tab:leaderboard'));
    this.bind(this.socialTab, true, () => this.event.emit('action', 'community-tab:social'));
    this.bind(this.closeButton, true, () => this.event.emit('action', 'community-close'));
    this.bind(this.retryButton, Boolean(this.failure), () => this.event.emit('action', 'community-retry'));
    this.loadingRoot.active = this.loading || Boolean(this.failure);
    this.loadingLabel.string = this.failure || '页面加载中…';
    this.retryButton.active = Boolean(this.failure);
    skinMarketNode(this.retryButton, 'secondary', 17);
    const retryText = this.retryButton.getChildByName('Text')?.getComponent(Label);
    if (retryText) retryText.color.fromHEX(MARKET_INK);
    this.feedbackLabel.string = this._model.feedback;
    this.feedbackLabel.node.active = Boolean(this._model.feedback);
    skinMarketNotice(this.feedbackLabel, 610, 46);
  }
}
