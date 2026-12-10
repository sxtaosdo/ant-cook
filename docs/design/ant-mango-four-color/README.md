# Ant｜Lv1 芒果四色试板

**历史归档：Owner 已否决蓝布，这版不再待评。** 当前看[无蓝布的局部描边候选](../ant-mango-outline/README.md)。以下保留原试板与当时验证，不是现用 Lv1。

按[棋盘玩法色与食材准入](../../../canvas/documents/febb2f5c-a8b2-4f52-9a30-ca57c3a37a97.md)先试一张 28×28 平色板。没有画 3D，没有改运行素材、色表、配置或玩家存档。

- [四色母稿与去蓝布轮廓](mango-master-review.png) · [28×28 原尺寸](mango-28.png) · [格位、色样、队列及出手顺序](trial.json)
- [同局面两种出手](mango-decisions.png) · [短屏 360×480](mango-phone-short.png) · [常用屏 393×852](mango-phone-tall.png) · [三类色觉模拟](mango-color-check.png)

## 母稿

沿用上一轮芒果的弯尖、红肩、单叶，在 28×28 原盘底 `#F8EBD7` 上手工定块。不把金橙分成多个暖色，不为小果梗单独送货；梗在母稿中和叶片共用绿色，立体稿才进一步交代体积。蓝布放在右下角，只是这一件配衬，不铺满背景。主评审图右下角去掉蓝布，仅用于确认食材轮廓，不是另一个关卡方案。

| 区域 | 试板色样 | 货量 | 玩法用途 |
|---|---|---:|---|
| 金橙果身 | `#F4A522` | 225（50.8%） | 主体，接蓝布新打开的下沿。 |
| 红肩 | `#F34F62` | 90（20.3%） | 初始不在队首；先搬蓝布可早取红肩组。 |
| 深绿叶（含梗） | `#175C46` | 75（16.9%） | 初始有一个绿叶组；中盘拆叶会露出红肩边缘。 |
| 蓝布托角 | `#467CCC` | 53（12.0%） | 两个独立货组，第一组新露出 8 格金橙；不是装饰性底色。 |

共 443 货格、16 个组，每组 20–33，沿用 5 列／5 基础槽。每色都过 23 格的货量线，都是一个四连通区域且包含 2×2 核心。深绿比方案色样 `#176451` 略深：同板最小 `100 × ΔE_OK` 正常 **20.8**，Machado 严重度 1.0 的 protan／deutan／tritan 分别 **11.0／14.2／16.6**；所有色对盘底（含模拟）最小 **19.9**。这些是平色筛值，不是可读性认证。

## 实际模型分支

用 [ColonyFlowModel](../../../assets/Colony/scripts/gameModel.ts) 的 `projectSettledSelection()` 读取搬完后的暴露格、实际队首及剩余槽。同一分支前状态复制后分别点合法队首；“新露出”只计仍在盘上、此前被挡住、这一步变得可达的格，不把本来能取的算进去。

| 局面 | 先出谁 | 搬完后看见什么 |
|---|---|---|
| 开局，三色可选 | A1 蓝 33 | 新露出 **8 格金橙**；左列露出红肩 30。红肩本来已有可达格，解锁的是队首，不是整个红区。 |
| 同一开局 | B1 金橙 29 | 新露出 **4 格蓝布**；第二列露出绿叶 25。两条首步都能继续清盘。 |
| 已搬 193/443（44%） | E2 红肩 30 | 新露出 **3 格金橙**；第五列前移到金橙 28。 |
| 同一中盘 | B2 绿叶 25 | 新露出 **2 格红肩、1 格金橙**；第二列前移到金橙 28。 |

开局、中盘和剩 83 格的比例图来自同一条离线轨迹；最后一格也从模型实际取货顺序提取。360×480 用 6 px/格、393×852 用 12 px/格，按现有关卡截图量级做阅读检查，不仿造游戏截屏。四个分支搬完后均腾空 5 槽；这是低压力入门分支，不是强制唯一解。

### 可复查的可解性

复用 [现有离线搬运重放](../../../scripts/asyncDifficultyReplay.mjs) 的 FIFO、路线、屏高及帧率等 8 个时序配置。蓝先、金橙先、中盘叶先三条完整顺序各跑 8 次：**24/24 均搬完 443 格，峰值占槽 1，不用道具或广告**。这证明所列顺序可清，不保证任意连点或给出玩家难度结论。可在仓根重放：

```bash
node --input-type=module <<'JS'
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { ASYNC_PROFILES, replayAsync } from './scripts/asyncDifficultyReplay.mjs';
const { grid, palette, piles, traces } = JSON.parse(fs.readFileSync('docs/design/ant-mango-four-color/trial.json', 'utf8'));
const cells = grid.flatMap((r, row) => [...r].flatMap((k, column) => k === '.' ? [] : [{ id: `cell-${row}-${column}`, row, column, color: palette[k].id }]));
const groups = piles.flatMap((p, pile) => p.map((v, depth) => ({ id: `${'ABCDE'[pile]}${depth + 1}`, color: palette[v[0]].id, count: +v.slice(1), pile, depth })));
const level = { level: 1, sourceId: 'review/mango-four', shape: 'NIGHT_MARKET', initialSlots: 5, queueColumns: 5, rows: 28, columns: 28, cells, groups };
const opt = (prefix, move) => [...prefix, move, ...traces.clear.slice(prefix.length).filter(id => id !== move)];
for (const ids of [traces.clear, opt([], traces.openGold[0]), opt(traces.opening, traces.midLeaf[0])]) {
  for (const profile of ASYNC_PROFILES) {
    const replay = replayAsync(level, ids.map(id => groups.findIndex(g => g.id === id)), 'main', profile);
    assert.deepEqual([replay.result, replay.transported, replay.external, replay.peak], ['SUCCESS', 443, true, 1], profile.name);
  }
}
console.log('24/24 replay passes');
JS
```

**下一个判断只看这张板：** 去掉标注能否认出芒果，右下蓝角读成配衬还是蓝果皮，短屏四种货能否跟队首快速配对。尚未组织五人盲配，也没有 Creator 实装或真机测试；母稿不算定稿，通过后才进入 3D。若蓝角始终需要靠文字解释或第四色不成立，按规则改试紫皮百香果，不追加芒果 3D。Lv45 另案，尚未出图。
