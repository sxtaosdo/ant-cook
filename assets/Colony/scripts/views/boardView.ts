import { _decorator, instantiate, Node, Prefab, screen, Sprite, SpriteFrame, UITransform, Vec3, view, Widget } from 'cc';
import mk from 'mk';

const { ccclass, property } = _decorator;

@ccclass('ColonyBoardView')
/** 棋盘 Prefab 视图：暴露 Content 根节点给 BoardPresentation。 */
export class ColonyBoardView extends mk.StaticViewBase {
  @property(Node)
  private contentRoot: Node | null = null;
  /** Optional art-only layer. Clear this field to ship without animated lanterns. */
  @property(Prefab) public lanternAmbient: Prefab | null = null;
  private ambient: Node | null = null;
  private defaultBackground: SpriteFrame | null = null;
  private backgroundPosition = new Vec3();
  private contentPosition = new Vec3();
  private contentVerticalCenter = 0;
  private framePosition = new Vec3();
  private defaultPlate: SpriteFrame | null = null;
  private plateSize = { width: 0, height: 0 };

  protected onLoad(): void {
    if (!this.contentRoot) throw new Error('Board Prefab is missing the Content binding');
    this.contentPosition = this.contentRoot.position.clone();
    this.contentVerticalCenter = this.contentRoot.getComponent(Widget)?.verticalCenter ?? 0;
    const plate = this.node.getChildByName('BoardFrame');
    this.framePosition = plate?.position.clone() ?? new Vec3();
    this.defaultPlate = plate?.getComponent(Sprite)?.spriteFrame ?? null;
    const box = plate?.getComponent(UITransform);
    if (box) this.plateSize = { width: box.width, height: box.height };
    const background = this.node.getChildByName('BackgroundArt');
    this.defaultBackground = background?.getComponent(Sprite)?.spriteFrame ?? null;
    if (background) this.backgroundPosition = background.position.clone();
  }

  /** Move the board content and frame together without shifting fullscreen scenery. */
  public setBoardVerticalOffset(offset: number, scale: number): void {
    const content = this.content;
    const widget = content.getComponent(Widget);
    // The grid's local center is at the authored frame center, not Content's origin.
    const contentOffset = offset + (this.framePosition.y - this.contentPosition.y) * (1 - scale);
    if (widget?.isAlignVerticalCenter) widget.verticalCenter = this.contentVerticalCenter + contentOffset;
    content.setPosition(this.contentPosition.x, this.contentPosition.y + contentOffset, this.contentPosition.z);
    const frame = this.node.getChildByName('BoardFrame');
    frame?.setPosition(this.framePosition.x, this.framePosition.y + offset, this.framePosition.z);
  }

  /** Keep frame, cells and the real receiver anchor in the same play-page layout. */
  public setPlayScaleAndReceiver(scale: number, receiverY: number, receiverScale: number): void {
    this.content.setScale(scale, scale, 1);
    this.node.getChildByName('BoardFrame')?.setScale(scale, scale, 1);
    const hole = this.node.getChildByName('AntHole');
    hole?.setPosition(0, receiverY, 0);
    hole?.setScale(0.85, receiverScale, 1);
  }

  /** One logical display pixel expressed in the scaled grid's local units. */
  public get mosaicPixelSize(): number {
    const pixelsPerUnit = view.getScaleX() * Math.abs(this.content.worldScale.x);
    return pixelsPerUnit > 0 ? screen.devicePixelRatio / pixelsPerUnit : 1;
  }

  /** 棋盘内容挂载点。 */
  public get content(): Node {
    if (!this.contentRoot) throw new Error('Board Prefab is missing the Content binding');
    return this.contentRoot;
  }

  /** Theme scenery is three independent sprites; daily play restores the serialized backdrop. */
  public setThemeLayers(layers: readonly { frame: SpriteFrame | null; x: number; y: number }[] | null): void {
    if (this.ambient?.isValid) this.ambient.active = false;
    const frameNode = this.node.getChildByName('BoardFrame');
    if (frameNode) frameNode.active = false;
    const hole = this.node.getChildByName('AntHole');
    if (hole) hole.active = false;
    const names = ['BackgroundArt', 'ThemeMid', 'ThemeNear'];
    names.forEach((name, index) => {
      const node = this.node.getChildByName(name);
      if (!node) throw new Error(`Board Prefab is missing ${name}`);
      const sprite = node.getComponent(Sprite)!;
      const layer = layers?.[index];
      const frame = layer?.frame ?? (index === 0 ? this.defaultBackground : null);
      node.active = Boolean(frame);
      sprite.spriteFrame = frame;
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      if (frame) node.getComponent(UITransform)!.setContentSize(frame.originalSize);
      node.setPosition(this.backgroundPosition.x + (layer?.x ?? 0), this.backgroundPosition.y + (layer?.y ?? 0), 0);
    });
    this.node.getChildByName('BackgroundArt')!.setSiblingIndex(0);
    this.node.getChildByName('ThemeMid')!.setSiblingIndex(1);
    this.contentRoot!.setSiblingIndex(2);
    this.node.getChildByName('ThemeNear')!.setSiblingIndex(3);
  }

  /** 首关使用独立场景与棋盘框；背景保持在屏幕中心，不随棋盘位移。 */
  public setFirstLevelSkin(background = this.defaultBackground, cover = false, plate = this.defaultPlate, size = this.plateSize): void {
    this.setThemeLayers([{ frame: background, x: 0, y: (cover ? 0 : 90) - this.node.position.y }]);
    if (cover && background) {
      const scenery = this.node.getChildByName('BackgroundArt')!;
      const box = scenery.getComponent(UITransform)!;
      const visible = view.getVisibleSize(), source = background.originalSize;
      const scale = Math.max(visible.width / source.width, visible.height / source.height);
      box.setContentSize(source.width * scale, source.height * scale);
    }
    if (this.lanternAmbient && !cover) {
      const scenery = this.node.getChildByName('BackgroundArt')!;
      const ambient = this.ambient ?? (this.ambient = instantiate(this.lanternAmbient));
      ambient.layer = scenery.layer;
      ambient.parent = scenery;
      ambient.active = true;
    }
    const frame = this.node.getChildByName('BoardFrame');
    if (!frame) throw new Error('Board Prefab is missing BoardFrame');
    const plateSprite = frame.getComponent(Sprite);
    if (plateSprite && plateSprite.spriteFrame !== plate) {
      // Preserve the prefab's authored bounds; Cocos can otherwise resize to the new texture.
      plateSprite.sizeMode = Sprite.SizeMode.CUSTOM;
      plateSprite.spriteFrame = plate;
    }
    frame.getComponent(UITransform)?.setContentSize(size.width, size.height);
    frame.active = true;
    frame.setSiblingIndex(1);
    this.content.setSiblingIndex(2);
    const hole = this.node.getChildByName('AntHole');
    if (hole) hole.active = true;
  }

}
