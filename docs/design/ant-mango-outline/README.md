# Ant｜Lv1 芒果：无蓝布的局部描边

**平色评审候选，尚未定稿。** Owner 已否决蓝布托角；[上一版](../ant-mango-four-color/README.md)只留作历史，不再作为交付选项。

- [无边／描边同轮廓对照](mango-outline-review.png) · [手机比例与残格](mango-outline-phones.png) · [开局分支与辨色](mango-outline-decisions.png)
- [28×28 原格 PNG](mango-28.png) · [试板格位、候选色和队列](trial.json)

## 具体改了什么

从上一版试板删除原有的 **53 个蓝布格**；食材自身的 390 个占格位置完全一致，不外扩、不加配件、不补背景。保留金橙、红肩、深绿叶原色，仅把下沿 22 个金橙格和 2 个红肩格重分为暖褐 `#512617`。这段边沿果皮右下侧走，较直处收细，阶梯转折有四连通和 2×2 落脚点，不绕一圈，也不逐格描线。底色仍是 `#F8EBD7`。

| 区域 | 货量 | 用途 |
|---|---:|---|
| 金橙果身 | 203（52.1%） | 主体，承接右下边打开的可达区。 |
| 红肩 | 88（22.6%） | 用红区分果身转折；首组暖褐点出后左列露出红肩队首。 |
| 叶和梗 | 75（19.2%） | 单叶保剪影，梗不单作一色。 |
| 暖褐下沿 | 24（6.2%） | 一个货组，搬完后果身下沿打开。 |

四个色区都四连通、各有 2×2 核心，390 格的最低货量为 20 格；共 14 组、每组 24–30、5 列／5 基础槽。暖褐只在试板显示，不改运行色表。按[准入稿](../../../canvas/documents/febb2f5c-a8b2-4f52-9a30-ca57c3a37a97.md)初筛，正常与 protan／deutan／tritan 模拟的最弱色对 `100 × ΔE_OK` 分别 **16.6／11.0／10.2／16.6**，盘底最弱 **19.9**，模拟并不代替真人辨色。

## 搬运检查

- 同一开局，先点 **暖褐 24**：搬完整段边后，新露 **13 格金橙及 2 格红肩**，左列进红肩 29。先点 **金橙 29**：新露 **3 格暖褐**，第二列进绿叶 25。前者不是为了多一组货而加的装饰线；这两种顺序都能继续。
- 已搬 165/390（42%）的中盘，先红肩 30 新露 3 格金橙；先绿叶 25 新露 2 格红肩和 1 格金橙。各分支等该组搬完再看，槽位都已释放，不要求玩家走唯一解。
- 用现有 `ColonyFlowModel` 取模拟局面。暖褐先、金橙先、中盘绿叶先各经 8 种离线搬运时序，**24/24 搬完 390 格，峰值占槽 1**，未用广告或道具。短屏 6 px/格与常用屏 12 px/格均为静态比例图，非 Creator 截图。

```bash
node --input-type=module <<'JS'
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { ASYNC_PROFILES, replayAsync } from './scripts/asyncDifficultyReplay.mjs';
const { grid, palette, piles, traces } = JSON.parse(fs.readFileSync('docs/design/ant-mango-outline/trial.json','utf8'));
const cells = grid.flatMap((r, row) => [...r].flatMap((k, column) => k === '.' ? [] : [{ id: `cell-${row}-${column}`, row, column, color: palette[k].id }]));
const groups = piles.flatMap((p, pile) => p.map((v, depth) => ({ id: `${'ABCDE'[pile]}${depth + 1}`, color: palette[v[0]].id, count: +v.slice(1), pile, depth })));
const level = { level: 1, sourceId: 'review/mango-outline', shape: 'NIGHT_MARKET', initialSlots: 5, queueColumns: 5, rows: 28, columns: 28, cells, groups };
const alt = (prefix, next) => [...prefix, next, ...traces.clear.slice(prefix.length).filter(id => id !== next)];
for (const ids of [traces.clear, alt([], traces.openGold[0]), alt(traces.opening, traces.midLeaf[0])]) {
  for (const profile of ASYNC_PROFILES) {
    const r = replayAsync(level, ids.map(id => groups.findIndex(g => g.id === id)), 'main', profile);
    assert.deepEqual([r.result, r.transported, r.external, r.peak], ['SUCCESS', 390, true, 1], profile.name);
  }
}
console.log('24/24 replay passes');
JS
```

请先看两张同轮廓图：这段深边是否还像果皮，且没有把轮廓压钝。真人盲配和 Creator 未验；本轮未做 3D、未换正式关卡、未动 Lv45。
