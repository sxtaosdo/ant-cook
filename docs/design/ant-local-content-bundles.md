# Ant｜本地内容分包

## 包与依赖

`Colony` 保留棋盘执行、运输、存档、奖励、日历、通用 UI 和内容注册接口。只有 `assets/AntContent` 下的叶目录标记为 Creator Asset Bundle；其父目录用于分组。

| 分组 | 叶包（前缀＋ID） | 运行职责 |
| --- | --- | --- |
| `ant-theme-` | `tropical-fruit`（1–12）、`tropical-vegetable`（13–24）、`orchard-fruit`（25–36）、`root-vegetable`（37–48）、`leafy-vegetable`（49–60） | 12 关分片、主题布置与收货表现、场景素材、轨图和食材。 |
| `ant-queen-` | `harbor`、`greenhouse`、`orchard` | 肖像、座驾装饰；价格、解锁、资格和补给继续由核心规则裁决。 |
| `ant-event-` | `weekend-orders`、`weekend-aid`、`supply-season`、`lunch-aid`、`dinner-aid`、`supper-aid` | 入口图和显示逻辑；只有周末三单有对局盘。周末活动包内的 `orders/{harbor,greenhouse,night-market}` 分别持有订单盘和物件图。 |

只允许内容包代码向核心引用。核心用 Bundle 名请求 Creator 加载，再经 [注册接口](../../assets/Colony/scripts/application/contentRegistry.ts) 读取包内实现，不 import 叶包源码（包括动态 import），也不在核心 Scene/Prefab 绑定叶包 UUID。叶包不横向引用。街景等跨包资源只留核心一份，保留原有画面。

## 何时加载

- 启动先读核心参数和 [主线索引](../../assets/Colony/config/level-index.json)。首页货车按需加载**当前下一关**主题的货品图；只有进入主线关才读该主题的棋盘分片。进度轨只在对应条带显示时取图。
- 蚁后肖像、座驾装饰按界面或对局实际需要加载；选果园蚁后打其他主题不会因此读取果园主题。每日挑战继续使用核心棋盘生成逻辑和共用美术。
- 活动大厅读取当前档期的入口和卡图，不读任何订单盘。只有选择一单且当前有资格进入时才读取、校验该单棋盘。关卡文件验证失败不会记录开局。过期历史、既有邀请及结算凭据不迁移、不重发。

## 编审与回归

构建前运行 `npm run config:validate`、`node --import tsx scripts/compileThemeCsv.mjs --check --assets`，并验证 [分包约束测试](../../tests/provider/ant-content-boundary.test.mjs)。候选目录仍用原四个聚合 JSON 契约；`npm run config:validate -- <候选目录>` 校验后才可隔离试玩，不直接写入游戏。主线旧格式可用 `node --import tsx scripts/exportAntMainConfig.mjs > /tmp/runtime-levels.json` 只读导出；[编辑器保存](../../LEVEL_JSON.md) 则只替换目标主题分片并备份原字节。CSV、生成的编辑器数据、开发测试盘均不进游戏包。

实际构建检查：用 Creator 3.8.8 的独立副本构建 Web Mobile。核 Core 与 14 个叶包 manifest 和入口，导出的 60＋3 张棋盘逐值对照迁移前数据。用短／长屏独立会话验证请求时机、重新进关、旧跳转拒绝和错误分支。Web Mobile 是本地实包验证，不代表真机、远程配置、小游戏平台分包、正式后台或发布。
