# Ant｜一张母稿，普通／挑战双版

**Owner 已确认双版生产规则。** 留白版用于普通关，彩色底纹满铺版用于挑战关。以下三对有评审图和可打开的棋盘草稿。普通 Lv1–Lv3 已接入主线；挑战稿仍只供评审和离线试解，不接每日、周末三单或摊位。

| 关卡 | 普通 · 留白 | 挑战 · 满铺 | 验证记录 |
|---|---|---|---|
| Lv1 芒果 | [棋盘](mango-normal.png) · [草稿](mango-normal.draft.json) · 938 格 | [棋盘](mango-challenge.png) · [草稿](mango-challenge.draft.json) · 1,976 格 | [队首和回放](mango-evidence.json) |
| Lv2 热带水果摊 | [棋盘](fruit-stall-normal.png) · [草稿](fruit-stall-normal.draft.json) · 1,018 格 | [棋盘](fruit-stall-challenge.png) · [草稿](fruit-stall-challenge.draft.json) · 1,976 格 | [队首和回放](fruit-stall-evidence.json) |
| Lv3 菠萝 | [棋盘](pineapple-normal.png) · [草稿](pineapple-normal.draft.json) · 1,020 格 | [棋盘](pineapple-challenge.png) · [草稿](pineapple-challenge.draft.json) · 1,976 格 | [队首和回放](pineapple-evidence.json) |

## 生产规则

1. **只画一次主体母稿。** 先按收藏原图定剪影、身份特征和朝向，再在正式目标网格画大色面。当前样板采用 38 列 × 52 行；以后按题材和目标手机尺寸选行列，**同一对的行列、位置、盘沿与格距必须一致**，不能各自裁边或缩放。留一圈空位给完整深色轮廓；只描主体外缘，内部用色块区分，真实开口可以有内缘（例如摊位窗口）。果皮和叶冠可用成片阶梯色，颗粒亮顶与暗底不产生额外货种。
2. **普通是留白版。** 只铺主体及整圈描边，其他位置露 `#F8EBD7` 盘芯，空格不可搬。第一批优先摆能看出路径的货组，不用加广告槽来补难度。
3. **挑战是满铺版。** 复制普通版，**每个非空格的位置、视觉色、玩法色都不许改**。只把空位补成连片的弧形、波纹等彩带；不用把背景解释成道具，不另发收藏品，不用碎点或新物件凑色。底纹由真实棋格组成，计入队列；盘芯留在底下，搬走后才露出。本批的背景由同一套确定性带状布局产生，各主题只改颜色和相位。画完整一圈不等于玩法上要先清完整一圈，应该能从打开的缺口进到内层。
4. **色样不等于货种。** 母稿的 `palette` 给每个视觉符号填 `hex` 与已有的游戏 `color`，同货种可有相邻阶梯色，不给浅亮斑、梗或果皮每个近色另造一箱。开局、中盘、残格分别核对棋格、队首、槽和在途配对；暖色、冷色底纹都不能抢主体。保留[既有准入评审](../../../canvas/documents/febb2f5c-a8b2-4f52-9a30-ca57c3a37a97.md)的货量、区分和实际开路检查，但不套用旧的「只做局部边／禁止彩色满铺」限制。当前预览色和 Creator 的现有 12 个逻辑色不是同一层；编辑器草稿不会自动带入渐变 PNG、半立体颗粒或同格距的运行布局，实装需保留母稿视觉映射并另验辨色。
5. **两版一起交，分别验证。** 每色的棋盘货量与待选区相等，单箱 1–99，使用原有槽数，无道具、无广告能清盘。挑战除了格数还要有真实的占槽取舍：本批两组内层货开局取不到，提前点会空占两槽；外部色带有独立队首，可以先打开通路。把「先点内层」和「先开路」都走一遍，不只看静态色数。上线前另验短屏可见面积、运输速度、真机掉帧和新手时长；满铺不意味着每个普通关也必须做成两千格。

## 复出一对的方法

在一个新目录输出。需要本机 Python + Pillow，以及项目既有 Node/tsx；没有运行时新增依赖。不在 `assets/` 里生成。

```bash
out="$(mktemp -d)/pairs"
python3 scripts/ant-board-pairs/render.py --out "$out" docs/design/ant-board-pairs/masters/*.json
node --import tsx scripts/ant-board-pairs/drafts.js "$out" docs/design/ant-board-pairs/masters/*.json
```

- 新图复制一个 `masters/*.json` 作为模板：更换收藏原图路径、名称和现有目标关号；在 `subject` 放**含深边的唯一矩阵**；选 `palette` 和 `backdrop`。`backdrop.bands` 的前 6 个字符是上方色带，后 11 个是下方的波纹色带；`shift` 调同一几何模板的相位。`challengeInterior` 可指定至多三种起手不可达的货色做等待见证，存量须够 20 格／组；生成器会拒绝一开始就可达的「假藏货」。新内容的玩法审核未通过时改母稿或队列，不手改其中一张渲染图。
- [双版渲染器](../../../scripts/ant-board-pairs/render.py)在一次生成输出两张 PNG 和一份同时记录两版的 `*-visual.json`。它检查完整暗边、符号合法和同矩阵，只在空格生成彩底；同一色颗粒素材和光向一致。
- [草稿生成器](../../../scripts/ant-board-pairs/drafts.js)按游戏同色 ID 配平队列，用实际模型做异步回放，输出六份同格式的 `*.draft.json` 和同题回执。打开[现有棋盘编辑器](../../../BOARD_EDITOR.md)的「打开草稿」可单独查看或试玩逻辑；挑战草稿的 `targetLevel` 是对应原题材的测试目标，不是要写到该主线入口。不要把挑战稿作为主线导入。要接每日、周末还是独立挑战入口，需先确认再处理版本与账本，不能互相覆盖。

## 本批依据与检查

- 已看 Owner 的第 29 关原图（本机 `.ohmygame/local/references/14772e9f0af44fc431196a3c65fc5276.jpg`）：借 38×52 的量级、整体深边、阶梯色、底纹组织，不复制人物或界面。芒果保留[已确认试样](../ant-mango-density/mango-density-comparison.png)两版的逐格视觉色；Lv2 用[当前收藏石座青白棚](../../../assets/Colony/art/toy-market/themes/tropical-fruit/collection/stall-new.png)，Lv3 用[当前收藏菠萝](../../../assets/Colony/art/toy-market/items/pineapple-256.png)的扇形叶冠和菱格果皮。P0001 `art/master-style-reference.md`（Accepted）与方向图 `art/review/visual-directions/direction-b-bright-neo-civic.png`（Review）仅用于明亮、圆厚颗粒方向，不引入其角色或剧情。本批是手定母稿和程序渲染，没有生成正式 3D 原画。
- 六份草稿均通过编辑器导入格式、逐色守恒、五个基础槽和同一 `LevelPipeline` 的稳定批次编译。九条轨迹（每张普通一条、每张挑战两条）各在八种运输时序复验：**72/72** 清完全部货格。挑战两组先点都不会发蚁；先开路全程峰值分别 2 / 3 / 2 槽（不等于最小槽数）；内层先点三关均曾用到 3 槽。两组路径说明第一手有影响，不代表所有选法都可通关或难度已验收。
- 评审阶段已看原图、两版及约 8 px 横格距的静态缩图；这些静态图不是实玩记录。

## 前三关普通版实装

- [热带水果运行分片](../../../assets/AntContent/themes/tropical-fruit/config/levels.json)包含前三关普通版；该次实装只替换前三关的棋盘、队列与表现数据，原关号、货物目标、五基础槽、收藏、首通和重玩规则不变。原周末芒果棋盘现保存在[港口小单](../../../assets/AntContent/events/weekend-orders/orders/harbor/config/board.json)，周末另两单与每日不变。Lv4–60 的关卡定义仍与原目录一致。五份 CSV 和旧难度证据继续记录上一套基线，不代表前三关新盘。
- 实装在同一个完整矩形网格逐格渲染，不裁掉留白，也不贴一张整图。槽、队首、工蚁和进度圆球用同货种的代表色；工蚁搬着实际拾取的颗粒色阶。缺少图块时仍保原格位、盘芯和代表色，用基础货格回退。旧色板并未全局覆盖。
- 只需更新普通版时，先在**新目录**产出图块和映射，再用正式运行解析器验证离线产物。基线可以是本版本文件；脚本保留已归档周末芒果盘，不向工作区资产目录写入。重新接入时要复验 Creator Web Mobile 和短屏实际搬运，不要用草稿编辑器直接写入挑战稿。

```bash
out="$(mktemp -d)"
python3 -B scripts/ant-board-pairs/runtimeAtlas.py "$out/atlas" docs/design/ant-board-pairs/masters/*.json
node --import tsx scripts/exportAntMainConfig.mjs > "$out/source-levels.json"
node --import tsx scripts/ant-board-pairs/runtime.js "$out/source-levels.json" \
  "$out/atlas/pair-mosaics.json" "$out/runtime-levels.json"
```
