import { _decorator, Color, Label, Node, Sprite, sys, UITransform, Vec3, view, Widget } from 'cc';
import { ColonySocialView } from '../../social/script/socialView';
import { ColonyPopupView } from './popupView';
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
    this.observeViewportLayout(() => {
      this.fitPanel();
      this.contentRoot?.getComponentInChildren(ColonySocialView)?.fitEmbeddedProfile();
    });
  }
  public render(): void {
    if (!this.panel || !this.contentRoot || !this.leaderboardTab || !this.socialTab || !this.closeButton
      || !this.loadingRoot || !this.loadingLabel || !this.retryButton || !this.feedbackLabel) throw new Error('Community shell binding is missing');
    this.fitPanel();
    const social = this._model.page.layout === 'social';
    this.leaderboardTab.getComponent(Sprite)!.color = new Color(social ? '#FFF9EB' : '#FFE2A7');
    this.socialTab.getComponent(Sprite)!.color = new Color(social ? '#FFE2A7' : '#FFF9EB');
    this.bind(this.leaderboardTab, true, () => this.event.emit('action', 'community-tab:leaderboard'));
    this.bind(this.socialTab, true, () => this.event.emit('action', 'community-tab:social'));
    this.bind(this.closeButton, true, () => this.event.emit('action', 'community-close'));
    this.bind(this.retryButton, Boolean(this.failure), () => this.event.emit('action', 'community-retry'));
    this.loadingRoot.active = this.loading || Boolean(this.failure);
    this.loadingLabel.string = this.failure || '页面加载中…';
    this.retryButton.active = Boolean(this.failure);
    this.feedbackLabel.string = this._model.feedback;
  }
  private fitPanel(): void {
    const panel = this.panel!;
    const contentRoot = this.contentRoot!;
    this.node.getComponent(Widget)?.updateAlignment();
    const fullHeight = Math.min(1200, view.getVisibleSize().height - 100);
    const root = this.node.getComponent(UITransform)!;
    const screenTop = root.convertToWorldSpaceAR(new Vec3(0, root.height * (1 - root.anchorY), 0)).y;
    const safeArea = sys.getSafeAreaRect(false);
    const safeTop = Math.min(screenTop, safeArea.y + safeArea.height);
    const panelTop = root.convertToWorldSpaceAR(new Vec3(0, fullHeight / 2, 0)).y;
    // Keep the community header below the wallet and its associated profile line.
    const trim = Math.max(0, panelTop - safeTop + 148);
    panel.height = fullHeight - trim;
    const panelNode = panel.node;
    panelNode.setPosition(panelNode.position.x, -trim / 2, panelNode.position.z);
    for (const [tab, center] of [[this.leaderboardTab!, -112], [this.socialTab!, 112]] as const) {
      tab.getComponent(UITransform)!.setContentSize(200, 88);
      const widget = tab.getComponent(Widget)!;
      widget.horizontalCenter = center;
      widget.updateAlignment();
    }
    const closeWidget = this.closeButton!.getComponent(Widget)!;
    closeWidget.right = 24;
    closeWidget.top = 24;
    closeWidget.updateAlignment();
    for (const content of [contentRoot, this.loadingRoot!]) {
      const widget = content.getComponent(Widget)!;
      widget.top = 148;
      widget.updateAlignment();
    }
  }
}
