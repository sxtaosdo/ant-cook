# Ant｜芒果与莲藕原图重画

状态：**待 Owner 美术评审**。仅 Ant 原图候选与平色试转图；不是 P0001 Canon 更新，不是游戏内素材替换，不改原收藏图、棋盘底色、正式格位、队列和蚂蚁路线。

后续评审稿：[先定实际格数的色块，再做 3D](color-blocks/README.md)。以下保留上轮候选供对照。

## 生成依据

- P0001 `art/master-style-reference.md`（Accepted），视觉参考来自 Owner 指定的 `art/review/`：`visual-directions/direction-b-bright-neo-civic.png`（Review 场景：明亮自然光、柔和反弹光、清爽色彩）和 `canteen-transport/owner-approved-v0.2.png`（已确认角色样本：单体圆厚造型和材质处理；不继承角色身份或外观）。两张原图均实际查看并传入 Codex Image。
- [旧芒果](../../../assets/Colony/art/toy-market/items/mango-256.png)和[旧莲藕](../../../assets/Colony/art/toy-market/items/lotus-root-256.png)分别作为构图、食材识别依据，不继承照片式表面纹理。不采用 R2 的 B 重构，棋盘保留原底色。

| 食材 | 透明底原图（1254×1254 PNG） | 平色对照 |
|---|---|---|
| Lv1 芒果 | [候选原图](../../../.ohmygame/media/generated/Draw-ONE-new-game-ready-high-resolution-2.png) | [28×28 / 8 色](mango-comparison.jpg) |
| Lv45 莲藕 | [候选原图](../../../.ohmygame/media/generated/Draw-ONE-new-game-ready-high-resolution.png) | [40×40 / 6 色](lotus-root-comparison.jpg) |

## 检查

对照下排依次是在用棋盘、旧原图与新原图各自的平色转格。后两列都直接用工程编辑器的 `imageBoard` 对透明原图采样，沿用游戏色表、对应限色数和相同算法，不手绘修正、不加格面光影。旧图对照复现了当前盘面；新图格数/配色分布不同，只用于美术判断，不能直接替换关卡数据。

- 芒果：新版去掉皮点，叶片及红黄分区在 28×28 下更连贯；自动限色仍会把部分投影并入棕色，接近色也可能只剩极少格。
- 莲藕：新版无泥斑，斜藕段和前切片保留，切片的孔在 40×40 下形成更清楚的一圈；各孔的深浅仍有落差，尚未做正式棋盘配色或队列复核。
- 画布「芒果与莲藕｜原图重画（待评）」供直接预览。未进行 Creator 运行验证，未替换或发布游戏。
