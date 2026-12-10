# Ant｜港湾票据 UI

状态：**Ant 本地运行界面及 Creator 实屏证据**，未发布。这里的图是游戏渲染，不是预制界面的图片蒙版；胜负标「预览」是隔离样例，不发真实奖励。适用 Ant，不涉及 Cook、P0001 Canon 或暂未获批的摊位高难挑战。

## 参考与使用边界

- Owner 指定的 [GAMEUI《蛋仔派对》](https://www.gameui.net/games/15374) 页面实见每日奖励、资料卡、赛季和获得物品画面。只取「主奖励一个视觉焦点、强弱动作分层、页签和状态分离」三点；未下载或导入站点素材。环境未安装 `game-hud-ui-advisor`，本轮由运行界面盘点、组件设计及实屏复查代替。
- `P0001/art/master-style-reference.md`（Accepted）与实读 `P0001/art/review/visual-directions/direction-b-bright-neo-civic.png`（Review，取自然光、暖反射与柔圆 Stylized PBR）；传入工具的是工作区同内容副本 `.ohmygame/local/references/p0001-food-redraw/direction-b-bright-neo-civic.png`。另传入 [Ant 热带水果摊](../../../assets/Colony/art/toy-market/themes/tropical-fruit/collection/stall-new.png)（Runtime，取棚布与木石结构）；不继承 P0001 样图人物与场景设定。
- [补给站插画源稿](../../../.ohmygame/media/generated/Create-an-ORIGINAL-beautiful-high-end-vi.png) 与参考相符：青白织物、圆厚木石、暖亮芒果，左侧保留暗底以放实际文本；没有新角色。源稿存画布；裁为 1300×396、透明圆角，经 Creator AssetDB 导入 [运行插画](../../../assets/Colony/art/toy-market/ui/r04/activity-desk.png)。只供限时活动标题下方使用；加载失败回退深青底，短屏直接收起装饰，不用模型图承载标题、时间或按钮。

## 统一组件与实际页面

| 页面 / 状态 | 视觉规则与运行覆盖 |
| --- | --- |
| 启动、首页、摊位 · [主流程](01-core.jpg) | 开始配送为唯一大按钮，实读下一关；摊位、手册、活动、蚁后原入口留在一排，短标签用于辨义。摊位主题、十二件进度、选中、未开放和完成依然由原状态控制。加载的颜色／提示共用票纸，保留进度和失败文案。 |
| 对局、道具、倍速、提示 · [短屏](04-compact.jpg) · [弹板](05-dialogs.jpg) | 茶青釉架更易区分暂存槽与货块，橙色视频锁与普通空槽分开；工具次数可读，图标及触点不更换。保原棋盘、队列、问号、教学、关卡轨和收尾。胜利票突出实物或勾章；失败票突出原因与重试。 |
| 手册、活动、商城、充值 · [经营](02-market.jpg) · [状态](06-states.jpg) | 手册每日／成就／收藏仍各自一条列表；选中用浅青，领取用深青，未开放／已领使用灰面和文字。活动和商城同一深青页眉，展示旧业务状态；不将预告当可玩，不打开充值或改变价格。 |
| 资料、排行榜、伙伴与消息、蚁后、GM · [社区与设置](03-community.jpg) · [弹板](05-dialogs.jpg) | 共用奶油卡面、选中、关闭与次操作；头像、角色、状态和按钮都按原业务数据。蚁后原解锁与在岗态仍区分。GM 保独立入口、四个开关、84 高及六列选关；没有新命令。 |

[共享组件](../../../assets/Colony/scripts/presentation/marketSkin.ts)在 Cocos 原节点上独立画底：奶油 `#FFFAEF`／深青字 `#203C3D`，页眉 `#123E43`，主要动作 `#17695E`，选中浅青 `#DAEFE5`，数字与装饰点少量用金。继续使用 750 宽设计坐标、现有安全区与列表裁剪。活动插画只在面板可用高达到 1250 设计单位时出现，不挤掉短屏订单；同一原生按钮既负责图标也负责标签触点。没有改 `.scene` / `.prefab`：原序列化组件、事件、滚动和所有权保留；动态尺寸、选中或到账状态需要在运行时投影。

## 验证范围

- Cocos Creator 3.8.8，绑定 Ant 工程 `91b38c2893a11ad6`。使用 `asset_refresh` 与 `preview_status`（会话 `ace0cc36-2632-4357-8b7a-3304d75cf278`），不刷新 Owner 标签；在该 Creator 服务的 `127.0.0.1:7456` 用独立 Edge 上下文触摸。进度场景用 `testOnly` 内存档，未用正式档。截图覆盖 393×852、360×480；开局真实派遣，另取 GM 胜负样例。捕获的 Page Error、Console Error、非取消请求失败及 HTTP 错误均为 0。
- 在两个尺寸都真实点击签到、每日赠钻：首颗起点与按钮币种图标重合，终点与顶部对应图标重合；保存成功后才开始，最后一枚到达后滚数。隔离档故障注入使主存档写失败，两种币均零增量、零飞币；重复赠钻及余额不足不发货币。活动预告三单为禁用，主题 12/12 仍显示已完成。
- `npm run typecheck`、`npm test` **703/703**。Creator Web Mobile `ant-204-harbor-ui` exit 36：包内活动 PNG 与源字节一致，12 步独立包内烟测实际打开未解锁活动并看到插画，返回首页进入主线 Lv1，四类运行诊断均为 0。构建以 `.203` 为父提交、带本轮 UI 源码，图中版本角标是结案提交前的 `.203`。本机报告：`temp/creator-ai-bridge/playtests/playtest-1796918963072.json`。
- 未覆盖真机触感／性能、真广告、真实充值、旋转与小程序包，也未逐一跑完 60 关或所有历史领奖分支。没有把共享皮肤覆盖等同为逐页重画 3D 场景或重新做业务。
