import { DEFAULT_PRESENTATION, DEFAULT_RAIL_LOOK, GAME_COLORS, MAX_DELIVERY_COUNT, parseLevelPresentation, parseRuntimeLevels, PRESENTATION_OPTIONS,
  PRESENTATION_THEMES, RAIL_LOOK_RANGES, resolveLevelPresentation, type DevelopmentLevelGroup, type LevelPresentationOptions, type RailLook } from '../../assets/Colony/scripts/application/levelCatalog.js';
import { draftDocument, importDraft, rowMajorOrder, rulesFor, type LevelDraft } from './groupsCore.js';
import { documentFor, type PaletteColor } from './core.js';
import { addBlock, basicExample, boardChangedSinceBlocks, changeBlock, clearBlocks, colorHex, colorLabel, createLinkGroup, dissolveLinkGroup, draftProblems, enterQueueConfiguration, friendlyError, generateBlocks, keyForBlock, linkGroupLabel, linkGroupsFor, linkMarker, moveBlock, prepareDraft, removeBlock, renderColorStatistics, toggleLinkMember, unlockBlock } from './groupsView.js';
import { openDraftPlaytest } from './playtest.js';
import { connectionStyle, mountGroupConnections } from './groupConnections.js';

const LOOK_LABELS: Record<string, string> = {
  entrance: '首次入场', nextEntrance: '普通下一关入场', transport: '搬运方式', delivery: '收货点', gameBackground: '棋盘背景',
  railBackground: '进度条主题底图', stallArt: '摊位外观', collectibleArt: '收集物外观',
  ripple: '中心波纹', 'rows-top-down': '从上到下逐排出现', restock: '从下到上补货', 'slot-origin': '从工作槽出发',
  'grid-origin': '从已占用的合法货物处出发', hole: '原洞口', cart: '满 8 箱换车（左进右出）', belt: '传送带（左进右出）',
  'night-market': '夜市补给站', 'tropical-fruit': '热带水果', 'tropical-vegetable': '热带蔬菜', 'orchard-fruit': '果园水果',
  'root-vegetable': '根茎蔬菜', 'leafy-vegetable': '叶菜', 'fruit-booth': '水果摊', 'market-booth': '通用夜市摊',
  icon: '图标素材', board: '展示素材', themeGap: '主题留白（设计像素）', returnDelayMs: '停止滑动到回位（毫秒）', returnDurationMs: '回位时间（毫秒）',
};

/** Uses the existing authorized iframe, but deliberately has no write-to-project request. */
function mountPresentationEditor(panel: HTMLElement): void {
  const section = document.createElement('details'); section.className = 'panel'; section.id = 'level-presentation-editor';
  section.innerHTML = `<summary>表现配置 · 主题默认 / 单关覆盖</summary>
    <p class="hint">先选择一份本地 <code>runtime-levels.json</code> 副本。只编辑表现，导出后用隔离构建或 Preview 复核，正式工程、服务和玩家存档不受影响。</p>
    <label>关卡目录副本 <input type="file" accept=".json,application/json" data-look="file"></label>
    <p data-look="status" role="status" aria-live="polite"></p>
    <fieldset disabled><legend>配置范围</legend><div class="toolbar"><label>范围 <select data-look="scope"><option value="level">单关覆盖</option><option value="theme">主题默认</option><option value="rail">进度条全局</option></select></label>
    <label data-look="level-wrap">主线关 <select data-look="level"></select></label><label data-look="theme-wrap" hidden>主题 <select data-look="theme"></select></label></div>
    <div class="toolbar" data-look="fields"></div><p class="hint">空值表示继承。进度条底图随当前关的主题段生效。摊位外观用摊位目标关的设置。货物处出发会改变取货时间，请实际复核难度。</p>
    <details><summary>查看和源文件的表现差异</summary><pre data-look="diff"></pre></details>
    <button class="primary" data-look="export">导出候选 JSON（不发布）</button></fieldset>`;
  panel.before(section);
  const get = <T extends HTMLElement>(name: string): T => section.querySelector(`[data-look="${name}"]`)! as T;
  const form = section.querySelector('fieldset')!, file = get<HTMLInputElement>('file'), status = get('status');
  const scope = get<HTMLSelectElement>('scope'), level = get<HTMLSelectElement>('level'), theme = get<HTMLSelectElement>('theme');
  const exportButton = get<HTMLButtonElement>('export');
  const label = (id: string): string => Object.hasOwn(LOOK_LABELS, id) ? LOOK_LABELS[id]! : id;
  for (let id = 1; id <= 60; id++) level.add(new Option(`LV ${id}`, String(id)));
  for (const id of PRESENTATION_THEMES) theme.add(new Option(label(id), id));
  let base: Record<string, unknown> | null = null, original = structuredClone(DEFAULT_PRESENTATION), current = structuredClone(original);
  let loadRevision = 0;
  const difference = (): string[] => {
    const values = (config: typeof current): Map<string, string | number> => {
      const leaves = new Map<string, string | number>();
      for (const [key, value] of Object.entries(config.rail)) leaves.set(`进度条 / ${label(key)}`, value);
      for (const [id, options] of Object.entries(config.themes)) for (const [key, value] of Object.entries(options)) leaves.set(`${label(id)} / ${label(key)}`, value);
      for (const [id, options] of Object.entries(config.levels)) for (const [key, value] of Object.entries(options)) leaves.set(`LV ${id} / ${label(key)}`, value);
      return leaves;
    };
    const before = values(original), after = values(current);
    return [...new Set([...before.keys(), ...after.keys()])].sort().flatMap(key => {
      const a = before.get(key), b = after.get(key);
      const value = (x: string | number | undefined): string => x === undefined ? '继承' : label(String(x));
      return a === b ? [] : [`${key}：${value(a)} → ${value(b)}`];
    });
  };
  const render = (): void => {
    const fields = get('fields'); fields.replaceChildren();
    const byLevel = scope.value === 'level', rail = scope.value === 'rail';
    get('level-wrap').style.display = byLevel ? '' : 'none';
    get('theme-wrap').style.display = byLevel || rail ? 'none' : '';
    const changes = difference(); get('diff').textContent = changes.join('\n') || '无表现变化';
    exportButton.disabled = !base || !changes.length;
    form.disabled = !base;
    if (!base) return;
    const run = (fn: () => void): void => {
      const previous = structuredClone(current);
      try { fn(); current = parseLevelPresentation(current); status.textContent = '候选有独立差异，不会覆盖正式关卡。'; }
      catch (cause) { current = previous; status.textContent = cause instanceof Error ? cause.message : String(cause); }
      render();
    };
    if (rail) for (const key of Object.keys(DEFAULT_RAIL_LOOK) as Array<keyof RailLook>) {
      const control = document.createElement('input'); control.type = 'number'; control.step = '1';
      const [min, max] = RAIL_LOOK_RANGES[key]; control.min = String(min); control.max = String(max);
      control.placeholder = `继承 ${DEFAULT_RAIL_LOOK[key]}`; control.value = current.rail[key] === undefined ? '' : String(current.rail[key]);
      control.onchange = () => run(() => { if (!control.value) delete current.rail[key]; else current.rail[key] = Number(control.value); });
      const row = document.createElement('label'); row.append(`${label(key)} `, control); fields.append(row);
    } else {
      const id = Number(level.value), themeId = byLevel ? PRESENTATION_THEMES[Math.floor((id - 1) / 12)]! : theme.value as typeof PRESENTATION_THEMES[number];
      const explicit = (byLevel ? current.levels[id] : current.themes[themeId]) ?? {};
      const inheritedConfig = byLevel ? current : undefined;
      const inherited = resolveLevelPresentation(inheritedConfig, id, themeId, true);
      for (const key of Object.keys(PRESENTATION_OPTIONS) as Array<keyof LevelPresentationOptions>) {
        const control = document.createElement('select'), fallback = inherited[key as keyof typeof inherited];
        control.dataset.presentationField = key;
        control.add(new Option(`继承 · ${fallback ? label(fallback) : key === 'railBackground' ? label(themeId) : '原素材'}`, ''));
        for (const value of PRESENTATION_OPTIONS[key]) control.add(new Option(label(value), value));
        control.value = explicit[key] ?? '';
        control.onchange = () => run(() => {
          const next = { ...explicit } as Record<string, string>;
          if (control.value) next[key] = control.value; else delete next[key];
          if (byLevel) {
            if (Object.keys(next).length) current.levels[id] = next; else delete current.levels[id];
          } else if (Object.keys(next).length) current.themes[themeId] = next; else delete current.themes[themeId];
        });
        const row = document.createElement('label'); row.append(`${label(key)} `, control); fields.append(row);
      }
    }
  };
  scope.onchange = level.onchange = theme.onchange = render;
  file.onchange = async () => {
    const selected = file.files?.[0]; file.value = ''; if (!selected) return;
    if (difference().length && !window.confirm('切换源文件会丢弃未导出的表现设置。继续吗？')) return;
    const revision = ++loadRevision;
    try {
      if (selected.size > 8 * 1024 * 1024) throw new Error('关卡目录不能超过 8 MB');
      const raw: unknown = JSON.parse(await selected.text());
      if (revision !== loadRevision) return;
      const valid = parseRuntimeLevels(raw);
      base = raw as Record<string, unknown>; original = structuredClone(valid.presentation ?? DEFAULT_PRESENTATION); current = structuredClone(original);
      status.textContent = '已加载副本。方块、货物、目标物和奖励数据会保持不变。'; render();
    } catch (cause) { if (revision === loadRevision) status.textContent = `无法导入：${cause instanceof Error ? cause.message : String(cause)}`; }
  };
  exportButton.onclick = () => {
    if (!base || !difference().length) return;
    const next = { ...base, presentation: parseLevelPresentation(current) };
    parseRuntimeLevels(next);
    const url = URL.createObjectURL(new Blob([JSON.stringify(next, null, 2) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'runtime-levels.presentation-candidate.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = '已请求下载。请保留原副本，并在隔离环境实测候选；未写回工程。';
  };
  render();
}

interface Options {
  read(): LevelDraft; commit(draft: LevelDraft): void; markSaved(): void; locked(): boolean;
  palette: PaletteColor[]; message(text: string, error?: boolean): void;
  pickFood(callback: (coordinate: string) => void): void; cancelFoodPick(): void;
}
export function mountGroupsEditor(options: Options): { render(): void; enterConfiguration(): void } {
  const panel = document.createElement('section'); panel.className = 'panel groups-editor'; panel.id = 'groups-editor';
  panel.innerHTML = `<h2>底部待选区</h2><p class="hint">每块的数字是要搬走的食物数量。同列从上往下出发；点击方块，在右侧修改。每种颜色的数字合计要与上方食物格数相同。</p>
    <div class="toolbar"><label>待选区 <select data-control="queues"><option>3</option><option>4</option><option>5</option></select>列</label><button data-action="generate" class="primary">自动填充待选区</button><button data-action="add">＋添加方块</button><button data-action="clear">全部删除</button><button data-action="example">载入普通示例</button><button data-action="export">保存整份草稿</button><button data-action="import">打开草稿</button><input data-control="file" type="file" accept=".json" hidden></div>
    <div class="toolbar"><label>目标主线关 <input data-control="level" type="number" min="1" max="60"></label><button data-action="save-project" class="primary">保存到工程</button></div><p data-control="save-status" role="status" aria-live="polite"></p>
    <p data-control="generation" class="hint" role="status"></p><div data-control="statistics" class="color-statistics" aria-label="棋盘与待选数量对照"></div>
    <h3 class="block-editing-title">方块编辑</h3>
    <p data-control="guide" class="editing-guide" role="status"></p>
    <div class="queue-layout"><div data-control="stage" class="queue-stage"><div data-control="groups" class="group-columns"></div></div><aside data-control="properties" class="block-properties" aria-label="选中方块的属性"></aside></div>
    <section class="link-panel" aria-label="一起出发分组"><h3>一起出发</h3><p class="hint">新建分组后，点方块加入或移出。同组按成员顺序以直线连接方块中心；线色与组号前的符号一致。每块只能属于一组；同列成员必须连续，出发时还要满足队首、钥匙和空槽规则。</p><div class="toolbar"><button data-action="new-link">＋新建组</button><button data-action="end-link">结束分组，编辑属性</button><button data-action="dissolve-link">解散当前组</button></div><div data-control="link-groups" class="link-group-tabs" role="group" aria-label="选择一起出发分组"></div><p data-control="link-status" role="status"></p><div data-control="link-members" class="link-members"></div></section>
    <div class="basic-validation"><p data-control="validity" role="status"></p><button data-action="check">检查关卡</button><button data-action="play" class="primary">试玩</button></div>
    <details class="advanced-settings"><summary>进阶操作：钥匙</summary><p class="hint">编号自动管理，无需输入。</p><div class="toolbar"><button data-action="key">放钥匙并关联方块</button><button data-action="cancel" hidden>取消当前操作</button></div></details>
    <details class="advanced-settings"><summary>高级设置：手动顺序、内部编号与候选编译</summary>
      <p class="hint">试玩使用所选目标关的工作槽规则；隔离候选不写正式工程。</p>
      <label><input data-control="manual" type="checkbox">手动指定食物顺序</label><button data-action="order">按当前图案重建食物顺序</button><textarea data-control="order" rows="3" aria-label="高级食物坐标顺序"></textarea>
      <label>指定解法的方块内部编号，用 | 分隔；留空自动寻找</label><textarea data-control="witness" rows="2" aria-label="高级解法顺序"></textarea><button data-action="witness">使用当前方块排列顺序</button>
      <details><summary>查看内部编号与钥匙坐标</summary><pre data-control="references"></pre></details>
      <p class="hint">编译检查只生成临时隔离候选；尚未找到解法时显示“暂时无法判断，仍需试玩”，不会误报可解或无解。</p><button data-action="preview">编译隔离候选并验证</button><p data-control="candidate-status" role="status"></p>
      <details><summary>技术回执与候选差异</summary><pre data-control="result"></pre><pre data-control="diff"></pre></details>
      <p class="hint">请先审阅差异。确认后只写入本轮新建的隔离副本，不写生产配置或真实存档。</p><button data-action="apply" disabled>确认差异并导入隔离副本</button>
    </details>`;
  document.querySelector('main')!.after(panel);
  mountPresentationEditor(panel);
  const get = <T extends HTMLElement>(name: string): T => panel.querySelector(`[data-control="${name}"]`)! as T;
  const action = (name: string): HTMLButtonElement => panel.querySelector(`[data-action="${name}"]`)!;
  const queues = get<HTMLSelectElement>('queues'), level = get<HTMLInputElement>('level'), list = get<HTMLDivElement>('groups'), properties = get<HTMLElement>('properties');
  const order = get<HTMLTextAreaElement>('order'), witness = get<HTMLTextAreaElement>('witness'), manual = get<HTMLInputElement>('manual');
  const validity = get<HTMLParagraphElement>('validity'), guide = get<HTMLParagraphElement>('guide'), candidateStatus = get<HTMLParagraphElement>('candidate-status');
  const result = get<HTMLPreElement>('result'), diff = get<HTMLPreElement>('diff');
  let busy = false, selectedId: string | null = null, selectedLinkId: string | null = null, pickingKey = false, keyCoordinate: string | null = null;
  const connections = mountGroupConnections(get('stage'), list);
  // Empty cellOrder means automatic; an explicit order is part of DraftHistory.
  const isManualOrder = (): boolean => options.read().cellOrder.length > 0;
  let candidate: { id: string; confirmation: string; draft: string } | null = null;
  const effective = (): LevelDraft => prepareDraft(options.read(), isManualOrder());
  const fail = (error: unknown): void => { const text = friendlyError(error); options.message(text, true); guide.textContent = text; };
  const run = (fn: () => void): void => { if (busy || options.locked()) return; try { fn(); } catch (error) { render(); fail(error); } };
  const commit = (draft: LevelDraft): void => { candidate = null; candidateStatus.textContent = ''; result.textContent = ''; diff.textContent = ''; options.commit(draft); };
  const cancelPlacement = (): void => { selectedLinkId = null; pickingKey = false; keyCoordinate = null; options.cancelFoodPick(); };
  const labelled = (label: string, node: HTMLElement): HTMLLabelElement => { const wrapper = document.createElement('label'); wrapper.append(label, node); return wrapper; };
  const smallButton = (text: string, fn: () => void): HTMLButtonElement => { const button = document.createElement('button'); button.textContent = text; button.onclick = () => run(fn); return button; };
  const appendLinkLabel = (target: HTMLElement, number: number, suffix = ''): void => {
    target.style.setProperty('--link-color', connectionStyle(number).color);
    const marker = document.createElement('span'); marker.className = 'link-marker'; marker.textContent = linkMarker(number);
    target.append(marker, ` 第${number}组${suffix}`);
  };
  const confirmReplacement = (): boolean => !options.read().groups.length && !rowMajorOrder(options.read().board).length || window.confirm('这会替换当前草稿。请先用“保存整份草稿”保存未完成的修改。继续吗？');
  function appendBlock(pile: number): void { const next = addBlock(options.read(), pile); selectedId = next.groups.at(-1)!.id; commit(next); }
  function updateGroup(id: string, change: Partial<DevelopmentLevelGroup>): void { commit(changeBlock(options.read(), id, change)); }
  function chooseBlock(id: string): void {
    if (pickingKey) {
      if (!keyCoordinate) throw new Error('先点击上方一个有食物的格子，再点击要锁住的方块。');
      const next = keyForBlock(options.read(), keyCoordinate, id); cancelPlacement(); selectedId = id; commit(next); options.message('钥匙已关联。搬走标“钥”的食物后，这块才会解锁。');
    } else if (selectedLinkId) { const next = toggleLinkMember(options.read(), selectedLinkId, id); selectedId = id; commit(next); }
    else { selectedId = id; render(); }
  }
  function render(): void {
    const draft = effective(), locked = busy || options.locked(), manualOrder = isManualOrder();
    if (candidate && candidate.draft !== JSON.stringify(draft)) { candidate = null; candidateStatus.textContent = '草稿已变化，请重新编译候选。'; diff.textContent = ''; }
    if (!draft.groups.some(item => item.id === selectedId)) selectedId = draft.groups[0]?.id ?? null;
    const linkGroups = linkGroupsFor(draft);
    if (!linkGroups.some(group => group.id === selectedLinkId)) selectedLinkId = null;
    queues.value = String(draft.queueColumns); level.value = String(draft.targetLevel); manual.checked = manualOrder;
    order.value = draft.cellOrder.join('|'); witness.value = draft.selectionOrder.join('|');
    guide.textContent = selectedLinkId ? `正在编辑${linkGroupLabel(draft, selectedLinkId)}，点击方块加入或移出；点“结束分组，编辑属性”恢复属性选择。` : pickingKey ? keyCoordinate ? '钥匙位置已选好。现在点击下方要锁住的方块。' : '点击上方有食物的格子放钥匙，再点击下方要锁住的方块。' : draft.groups.length ? '点击彩色方块编辑属性；问号在编辑时保留真实颜色和数量，试玩时按游戏规则隐藏。' : '首次画好棋盘后点“完成棋盘，配置待选区 ↓”；也可以点“自动填充待选区”或手动添加。';
    action('cancel').hidden = !pickingKey;
    action('generate').textContent = '自动填充待选区';
    get<HTMLParagraphElement>('generation').textContent = boardChangedSinceBlocks(draft) ? '棋盘已变化：已保留手调数量、问号、钥匙和分组。对照统计卡继续手调，或点“自动填充待选区”明确替换。' : '首次进入时按每种颜色的总数生成一块普通方块。数量一致不代表可通关；后续绘制不会覆盖手调结果。“全部删除”可撤销，删除后不会自动长回。';
    renderColorStatistics(get('statistics'), draft, options.palette);
    const tabs = get<HTMLDivElement>('link-groups'); tabs.replaceChildren();
    for (const link of linkGroups) { const tab = smallButton('', () => { cancelPlacement(); selectedLinkId = link.id; render(); }); appendLinkLabel(tab, link.number, ` · ${link.members.length}块`); tab.setAttribute('aria-pressed', String(selectedLinkId === link.id)); tabs.append(tab); }
    const selectedLink = linkGroups.find(link => link.id === selectedLinkId);
    get<HTMLParagraphElement>('link-status').textContent = selectedLink ? `${linkGroupLabel(draft, selectedLink.id)}：${selectedLink.members.length}块${selectedLink.members.length < 2 ? '，至少加入2块才能一起出发。' : '；再点成员可移出。'}` : linkGroups.length ? '选择上方分组查看成员；不同组以符号和编号区分。' : '还没有分组。点“＋新建组”，再点上方方块。';
    const linkMembers = get<HTMLDivElement>('link-members'); linkMembers.replaceChildren();
    for (const member of selectedLink?.members ?? []) linkMembers.append(smallButton(`${colorLabel(member.color)} · 第${member.pile + 1}列第${member.depth + 1}块 · 移出`, () => commit(toggleLinkMember(options.read(), selectedLink!.id, member.id))));
    list.replaceChildren(); list.style.gridTemplateColumns = `repeat(${draft.queueColumns}, minmax(90px, 1fr))`;
    for (let pile = 0; pile < draft.queueColumns; pile++) {
      const column = document.createElement('div'); column.className = 'queue-column';
      const heading = document.createElement('h3'); heading.textContent = `第${pile + 1}列`; column.append(heading);
      const members = draft.groups.filter(group => group.pile === pile).sort((a, b) => a.depth - b.depth);
      if (!members.length) { const empty = document.createElement('p'); empty.className = 'empty-column'; empty.textContent = '还没有方块'; column.append(empty); }
      for (const group of members) {
        const card = smallButton('', () => chooseBlock(group.id)); card.className = 'queue-block'; card.dataset.blockId = group.id; card.style.backgroundColor = colorHex(group.color, options.palette);
        const isMember = Boolean(selectedLinkId && group.linkId === selectedLinkId);
        if (selectedLinkId) card.classList.add(isMember ? 'link-member-selected' : 'link-member-dim');
        card.setAttribute('aria-pressed', String(selectedLinkId ? isMember : selectedId === group.id));
        card.setAttribute('aria-label', `第${pile + 1}列第${group.depth + 1}块，${colorLabel(group.color)}，${group.count}，${group.mystery ? '问号方块' : '普通方块'}${group.linkId ? `，${linkGroupLabel(draft, group.linkId)}` : ''}${group.lockId ? '，有锁' : ''}`);
        const number = document.createElement('strong'); number.textContent = group.mystery ? '?' : String(group.count);
        const name = document.createElement('span'); name.textContent = `${colorLabel(group.color)}${group.mystery ? ` · 问号 · 真实${group.count}` : ''}`;
        const badges = document.createElement('span'); badges.className = 'block-badges';
        const link = linkGroups.find(item => item.id === group.linkId);
        if (link) appendLinkLabel(badges, link.number);
        if (group.lockId) badges.append(' 锁');
        card.append(number, name, badges); column.append(card);
      }
      const add = smallButton('＋添加', () => appendBlock(pile)); add.className = 'add-block'; column.append(add); list.append(column);
    }
    connections.update(linkGroups.map(link => ({ id: link.id, number: link.number, members: link.members.map(member => member.id) })), selectedLinkId);
    properties.replaceChildren();
    const group = draft.groups.find(item => item.id === selectedId);
    const title = document.createElement('h3'); title.textContent = group ? `第${group.pile + 1}列 · 第${group.depth + 1}块` : '方块属性'; properties.append(title);
    if (!group) { const hint = document.createElement('p'); hint.textContent = '先添加一块，或点击左侧方块。'; properties.append(hint); }
    else {
      const color = document.createElement('select');
      GAME_COLORS.forEach(id => { const option = document.createElement('option'); option.value = id; option.textContent = colorLabel(id); color.append(option); }); color.value = group.color;
      color.onchange = () => run(() => updateGroup(group.id, { color: color.value as DevelopmentLevelGroup['color'] }));
      const count = document.createElement('input'); count.type = 'number'; count.min = '1'; count.max = String(MAX_DELIVERY_COUNT); count.value = String(group.count); count.onchange = () => run(() => updateGroup(group.id, { count: Number(count.value) }));
      const pile = document.createElement('select'); for (let index = 0; index < draft.queueColumns; index++) { const option = document.createElement('option'); option.value = String(index); option.textContent = `第${index + 1}列`; pile.append(option); } pile.value = String(group.pile); pile.onchange = () => run(() => updateGroup(group.id, { pile: Number(pile.value) }));
      const mystery = document.createElement('input'); mystery.type = 'checkbox'; mystery.checked = Boolean(group.mystery); mystery.onchange = () => run(() => { const next = options.read(); next.groups = next.groups.map(item => { if (item.id !== group.id) return item; const { mystery: _mystery, ...plain } = item; return mystery.checked ? { ...plain, mystery: true as const } : plain; }); next.selectionOrder = []; commit(next); });
      properties.append(labelled('颜色', color), labelled('数字（食物数量）', count), labelled('所在列', pile), labelled('问号方块（先隐藏颜色和数字）', mystery));
      const moves = document.createElement('div'); moves.className = 'toolbar'; moves.append(smallButton('上移', () => commit(moveBlock(options.read(), group.id, -1))), smallButton('下移', () => commit(moveBlock(options.read(), group.id, 1)))); properties.append(moves);
      if (group.linkId) properties.append(smallButton(`从${linkGroupLabel(draft, group.linkId)}移出`, () => commit(toggleLinkMember(options.read(), group.linkId!, group.id))));
      if (group.lockId) properties.append(smallButton('移除这块的锁', () => commit(unlockBlock(options.read(), group.id))));
      properties.append(smallButton('删除方块', () => commit(removeBlock(options.read(), group.id))));
    }
    const problems = draftProblems(draft);
    validity.textContent = problems.length ? problems.join('；') : '颜色和数量已匹配，结构检查通过。接下来点“试玩”检查实际出发顺序。';
    get<HTMLPreElement>('references').textContent = JSON.stringify({ groups: draft.groups, cellKeys: draft.cellKeys }, null, 2);
    for (const control of panel.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input,select,textarea')) control.disabled = locked;
    for (const button of panel.querySelectorAll<HTMLButtonElement>('button')) button.disabled = locked;
    order.disabled = locked || !manualOrder;
    action('play').disabled = action('preview').disabled = action('save-project').disabled = locked || problems.length > 0;
    action('apply').disabled = locked || !candidate;
    action('end-link').disabled = action('dissolve-link').disabled = locked || !selectedLink;
    action('clear').disabled = locked || !draft.groups.length && !Object.keys(draft.cellKeys).length && !linkGroups.length;
  }
  queues.onchange = () => run(() => { const next = options.read(), value = Number(queues.value); if (next.groups.some(group => group.pile >= value)) throw new Error('先把即将删除列里的方块移到其他列，再减少列数。'); next.queueColumns = value as 3 | 4 | 5; commit(next); });
  level.onchange = () => run(() => { const next = options.read(); next.targetLevel = Number(level.value); commit(next); });
  manual.onchange = () => run(() => { const next = options.read(); next.cellOrder = manual.checked ? rowMajorOrder(next.board) : []; commit(next); });
  order.onchange = () => run(() => { const next = options.read(); next.cellOrder = order.value.trim() ? order.value.trim().split('|') : []; commit(next); });
  witness.onchange = () => run(() => { const next = options.read(); next.selectionOrder = witness.value.trim() ? witness.value.trim().split('|') : []; commit(next); });
  action('order').onclick = () => run(() => { const next = options.read(); next.cellOrder = rowMajorOrder(next.board); commit(next); });
  action('witness').onclick = () => run(() => { const next = options.read(); next.selectionOrder = next.groups.map(group => group.id); commit(next); });
  action('add').onclick = () => run(() => appendBlock(options.read().groups.find(item => item.id === selectedId)?.pile ?? 0));
  action('generate').onclick = () => run(() => { const current = options.read(); if ((current.groups.length || Object.keys(current.cellKeys).length || linkGroupsFor(current).length) && !window.confirm('这会替换全部待选方块及其问号、钥匙和一起出发分组，保留棋盘。可撤销；需要保留旧版本时请先保存整份草稿。继续更新吗？')) return; const next = generateBlocks(current); cancelPlacement(); selectedId = null; commit(next); options.message('已按各色总数生成普通方块，可继续拆分、调列和设置规则；数量一致仍需试玩。'); });
  action('clear').onclick = () => run(() => { cancelPlacement(); selectedId = null; commit(clearBlocks(options.read())); options.message('已删除全部待选方块及其关联，棋盘保留。可撤销；重新进入不会自动生成。'); });
  action('example').onclick = () => run(() => { if (!confirmReplacement()) return; cancelPlacement(); selectedId = null; const next = basicExample(); next.cellOrder = []; commit(next); options.message('普通示例已载入：两块莓红和一块柑橘，可直接点“试玩”。'); });
  action('new-link').onclick = () => run(() => { const created = createLinkGroup(options.read()); cancelPlacement(); selectedLinkId = created.id; commit(created.draft); });
  action('end-link').onclick = () => run(() => { cancelPlacement(); render(); });
  action('dissolve-link').onclick = () => run(() => { if (!selectedLinkId) return; const next = dissolveLinkGroup(options.read(), selectedLinkId); cancelPlacement(); commit(next); });
  action('key').onclick = () => run(() => { cancelPlacement(); pickingKey = true; options.pickFood(coordinate => { if (!pickingKey) return; keyCoordinate = coordinate; render(); options.message('现在点击下方要锁住的方块。'); }); render(); document.querySelector('#board')!.scrollIntoView({ block: 'center' }); });
  action('cancel').onclick = () => run(() => { cancelPlacement(); render(); });
  action('check').onclick = () => run(() => { const problems = draftProblems(effective()); options.message(problems.length ? problems.join('；') : '结构检查通过，尚未判断解法；请点“试玩”。', problems.length > 0); render(); });
  action('play').onclick = () => run(() => { cancelPlacement(); openDraftPlaytest(effective(), options.palette); render(); });
  action('export').onclick = () => run(() => { const draft = options.read(), value = draftDocument(draft), url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })), link = document.createElement('a'); link.href = url; link.download = `level-${draft.targetLevel}-draft.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); options.markSaved(); options.message('已保存整份草稿，包含食物图案、方块、问号、连体和钥匙。'); });
  action('save-project').onclick = async () => {
    if (busy || options.locked()) return;
    const draft = effective(), feedback = get<HTMLParagraphElement>('save-status');
    if (!window.confirm(`保存第${draft.targetLevel}关到当前蚂蚁工程JSON？原文件会保留本地备份。`)) return;
    busy = true; feedback.textContent = '正在保存到工程…'; render();
    try {
      const current = await fetch('/api/level/runtime-config', { cache: 'no-store' });
      const state = await current.json() as { hash?: string; error?: string };
      if (!current.ok || !state.hash) throw new Error(state.error ?? '无法读取工程关卡JSON');
      if (JSON.stringify(effective()) !== JSON.stringify(draft)) throw new Error('草稿已变化，请重新保存');
      const response = await fetch('/api/level/save-project', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draft: draftDocument(draft), expectedHash: state.hash }) });
      const result = await response.json() as { error?: string; level?: number; hash?: string; relativePath?: string };
      if (!response.ok) throw new Error(result.error ?? '保存失败');
      feedback.textContent = `第${result.level}关已保存到 ${result.relativePath?.split('/').at(-1) ?? '关卡配置'}。等待 Creator 导入完成后，重新启动预览即可读取。`;
      options.message(feedback.textContent);
    } catch (error) {
      feedback.textContent = `保存到工程失败：${error instanceof Error ? error.message : String(error)}`;
      options.message(feedback.textContent, true);
    } finally { busy = false; render(); }
  };
  const file = get<HTMLInputElement>('file'); action('import').onclick = () => run(() => file.click());
  file.onchange = async () => { const chosen = file.files?.[0]; file.value = ''; if (!chosen || busy || options.locked()) return; busy = true; render(); try { if (chosen.size > 1024 * 1024) throw new Error('草稿不能超过1MB'); const draft = importDraft(JSON.parse(await chosen.text()) as unknown); if (!confirmReplacement()) return; cancelPlacement(); selectedId = null; commit(draft); options.markSaved(); options.message('已打开初始草稿。'); } catch (error) { fail(error); } finally { busy = false; render(); } };
  action('preview').onclick = async () => {
    if (busy || options.locked()) return; const draft = effective(); busy = true; candidate = null; candidateStatus.textContent = '正在检查隔离候选…'; render();
    try {
      const response = await fetch('/api/level/preview', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({board: documentFor(draft.board), rules: rulesFor(draft), level: draft.targetLevel}) });
      const data = await response.json() as {error?: string; id: string; confirmation: string; diff: string; outputRoot: string; validation: {status: string}; selectionOrder: number[]};
      if (!response.ok) throw new Error(data.error ?? '候选检查失败');
      if (JSON.stringify(effective()) !== JSON.stringify(draft)) throw new Error('编译期间草稿已改变，请重新编译。');
      if (data.validation.status !== 'WITNESS_PASS_STABLE_BATCH') throw new Error('UNKNOWN');
      if (draft.selectionOrder.length === 0) { draft.selectionOrder = data.selectionOrder.map(index => draft.groups[index]!.id); const next = options.read(); next.selectionOrder = draft.selectionOrder; options.commit(next); }
      candidate = {id: data.id, confirmation: data.confirmation, draft: JSON.stringify(draft)};
      result.textContent = JSON.stringify({候选目录: data.outputRoot, 验证: data.validation}, null, 2); diff.textContent = data.diff;
      candidateStatus.textContent = '已找到一条通关顺序，仍需试玩和游戏画面验证。请先审阅候选差异。'; options.message(candidateStatus.textContent);
    } catch (error) { result.textContent = error instanceof Error ? error.message : String(error); candidateStatus.textContent = friendlyError(error); options.message(candidateStatus.textContent, true); }
    finally { busy = false; render(); }
  };
  action('apply').onclick = async () => {
    if (busy || !candidate || options.locked()) return; const value = candidate; busy = true; render();
    try { const response = await fetch('/api/level/apply', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id: value.id, confirmation: value.confirmation})}); const data = await response.json() as {error?: string; imported?: unknown}; if (!response.ok) throw new Error(data.error ?? '隔离导入失败'); candidate = null; result.textContent += `\n${JSON.stringify(data, null, 2)}`; candidateStatus.textContent = '已导入本轮隔离副本。正式关卡和存档未写入。'; options.message(candidateStatus.textContent); }
    catch (error) { result.textContent += `\n${String(error)}`; fail(error); } finally { busy = false; render(); }
  };
  const enterConfiguration = (): void => run(() => { const current = options.read(), next = enterQueueConfiguration(current); cancelPlacement(); if (JSON.stringify(next) !== JSON.stringify(current)) { selectedId = null; commit(next); options.message('已按棋盘首次生成待选方块。对照统计卡修改，再检查和试玩。'); } else render(); });
  render(); return {render, enterConfiguration};
}
