import { SpriteFrame, Texture2D } from 'cc';
import mk from 'mk';
import type { ColonyReadModel } from '../application/contracts';
import type { themeForLevel } from '../application/operationalLevels';
import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import { MOSAIC_ASPECT, type BoardPresentation } from './boardPresentation';
import { deriveBoardGeometry } from './boardGeometry';
import type { TransportPresentation } from './transportPresentation';
import { registeredAntContent } from '../application/contentRegistry';
import { contentAsset, loadThemeBackdrop } from './contentBundles';
import { PRESENTATION_THEMES, presentationBackgroundPath, resolveLevelPresentation, type LevelPresentationOptions, type ThemeId } from '../application/levelPresentationConfig';

export function resolveRoundPresentation(session: ColonySceneBootstrap, level: number, theme?: ThemeId): ReturnType<typeof resolveLevelPresentation> {
  if (session.round?.mode !== 'main') return resolveLevelPresentation(undefined, level);
  const config = session.catalog?.presentation;
  const content = theme && registeredAntContent('theme', theme);
  return { ...resolveLevelPresentation(undefined, level, theme), ...content && content.presentation,
    ...theme && config?.themes[theme], ...theme && config?.levels[String(level)] };
}

async function showThemeHud(session: ColonySceneBootstrap, read: ColonyReadModel, target: ReturnType<typeof themeForLevel>, isCurrent: () => boolean): Promise<void> {
  const hud = session.hudView!;
  const config = session.catalog?.presentation;
  const single = !target || session.round?.mode === 'weekend-order';
  const art = Object.fromEntries(PRESENTATION_THEMES.map(theme => [theme, config?.themes[theme]?.railBackground ?? theme]));
  if (target) art[target.theme.id] = resolveLevelPresentation(config, read.currentLevel, target.theme.id).railBackground ?? art[target.theme.id];
  await hud.showLevelRail(read.currentLevel, target?.item.name ?? '', target?.theme.id ?? 'tropical-fruit',
    read.snapshot.board.length, read.snapshot.remainingCells, isCurrent, single, single ? undefined : config?.rail, target ? art : undefined);
  if (!isCurrent()) return;
  hud.setFirstLevelSkin(true, read.currentLevel);
  if (session.round?.mode === 'daily' || session.round?.mode === 'weekend-order') hud.setDailyChallenge(read.snapshot.board.length, read.snapshot.remainingCells);
  hud.setResources(session.progress?.snapshot().coins ?? 0, session.progress?.snapshot().diamonds ?? 0);
}

const MOSAIC_TRIAL_LEVELS = new Set([45]);
const PAIRED_MOSAIC_SPAN = 642;
const BOARD_ART = 'assets/Colony/art/toy-market/ui/r04/gameplay';

/** Apply the authored board only to its main round; other rounds keep the shared skin. */
async function showThemeLevel(
  session: ColonySceneBootstrap,
  board: BoardPresentation,
  transport: TransportPresentation,
  isCurrent: () => boolean,
  read: ColonyReadModel,
  background: NonNullable<LevelPresentationOptions['gameBackground']>,
  eventBackdrop?: string,
): Promise<void> {
  const boardView = session.boardView!, level = read.currentLevel;
  const mosaic = session.round?.mode === 'main' && !session.round.legacyCollection ? session.catalog?.levels[level - 1]?.mosaic : undefined;
  const grid = mosaic && { rows: mosaic.grid.length, columns: mosaic.grid[0]!.length, aspect: MOSAIC_ASPECT };
  const span = grid ? PAIRED_MOSAIC_SPAN : session.round?.mode === 'main' && [2, 6, 7].includes(level) ? 544 : 584;
  const geometry = grid && deriveBoardGeometry(read.snapshot.board, span, grid);
  const plateSize = geometry && grid ? { width: geometry.cellWidth! * grid.columns + 32, height: geometry.cellSize * grid.rows + 32 } : undefined;
  const loadFrame = async (path: string): Promise<SpriteFrame> => {
    const frame = await contentAsset(path, SpriteFrame, boardView.node);
    if (!isCurrent()) throw new Error('Theme presentation superseded');
    if (!frame) throw new Error(`Missing theme image: ${path}`);
    return frame;
  };
  const loadMosaicTrial = async (): Promise<{ tile: SpriteFrame; plate: SpriteFrame } | null> => {
    if (session.round?.mode !== 'main' || !MOSAIC_TRIAL_LEVELS.has(level)) return null;
    try {
      const [tile, plate] = await Promise.all([
        loadFrame(`${BOARD_ART}/bead-cell.png`), loadFrame(`${BOARD_ART}/bead-board.png`),
      ]);
      return { tile, plate };
    } catch (error) {
      if (isCurrent()) console.warn('Optional mosaic skin unavailable; keeping the original board', error);
      return null;
    }
  };
  const loadMosaicAtlas = async (): Promise<Texture2D | null> => {
    if (!mosaic) return null;
    try {
      const atlas = await mk.asset.get(`db://${BOARD_ART}/pair-beads.png`, Texture2D, boardView.node);
      if (!atlas) throw new Error('Missing bead atlas');
      return isCurrent() ? atlas : null;
    } catch (error) {
      if (isCurrent()) console.warn('拼豆图块不可用，保留棋盘格位并使用基础货色', error);
      return null;
    }
  };
  try {
    const art = session.boardVisualAssets;
    const nightMarket = (): SpriteFrame | Promise<SpriteFrame> => art?.nightMarket ?? loadFrame(presentationBackgroundPath('night-market'));
    const [cellFrame, mosaicFrame, backgroundFrame, cardFrame, trial, atlas] = await Promise.all([
      art?.cell ?? loadFrame(`${BOARD_ART}/cargo-cell.png`),
      art?.mosaic ?? loadFrame(`${BOARD_ART}/mosaic-cell.png`).catch(() => null),
      eventBackdrop ? (eventBackdrop === presentationBackgroundPath('night-market') ? Promise.resolve(nightMarket()) : loadFrame(eventBackdrop)).then(frame => ({ frame, cover: false }))
        : background === 'night-market' ? Promise.resolve(nightMarket()).then(frame => ({ frame, cover: false }))
        : loadThemeBackdrop(background, boardView.node).then(frame => { if (!frame) throw new Error(`Missing theme image: ${background}`); return { frame, cover: true }; }).catch(async error => {
          if (!isCurrent()) throw error;
          return { frame: await nightMarket(), cover: false };
        }),
      art?.stack ?? loadFrame('assets/Colony/art/toy-market/ui/r07/number-card-neutral.png'),
      loadMosaicTrial(),
      loadMosaicAtlas(),
    ]);
    if (!isCurrent()) return;
    // Let the tile's own soft edge separate neighbors, without exposing channels of plate between them.
    board.setSquareTile(trial?.tile ?? mosaicFrame ?? cellFrame, span, trial ? 0 : boardView.mosaicPixelSize);
    transport.setSquareTile(cellFrame);
    if (mosaic) {
      try { board.setMosaic(mosaic, atlas); }
      catch (error) {
        console.warn('拼豆图块布局不符，保留棋盘格位并使用基础货色', error);
        board.setMosaic(mosaic, null);
      }
      transport.setPuzzle(id => board.pieceForCell(id), color => board.stockColor(color));
    }
    boardView.setFirstLevelSkin(backgroundFrame.frame, backgroundFrame.cover, trial?.plate, plateSize);
    session.toolBarView!.setFirstLevelSkin(true);
    board.setStackTile(cardFrame);
    board.setStackChain(session.stackChainFrame);
  } catch (error) {
    if (!isCurrent()) return;
    console.error('Failed to load gameplay art; using serialized cell visuals', error);
    board.setSquareTile(session.cellFrame!, span, boardView.mosaicPixelSize);
    transport.setSquareTile(session.cellFrame!);
    if (mosaic) {
      board.setMosaic(mosaic, null);
      transport.setPuzzle(null, color => board.stockColor(color));
      boardView.setFirstLevelSkin(undefined, false, undefined, plateSize);
    } else boardView.setThemeLayers(null);
  }
}

/** Complete a page's resource projection only while it still owns these presentations. */
export async function prepareThemePresentation(
  session: ColonySceneBootstrap,
  board: BoardPresentation,
  transport: TransportPresentation,
  read: ColonyReadModel,
  target: ReturnType<typeof themeForLevel>,
  ownsPresentations: () => boolean,
  revealRestock?: () => void,
  startDelivery?: () => Promise<void> | undefined,
  queenLanding?: Promise<boolean>,
): Promise<void> {
  const generation = session.generation;
  const boardView = session.boardView!;
  const hudView = session.hudView!;
  const slotView = session.slotView!;
  const toolBarView = session.toolBarView!;
  const playRoot = session.playRoot!;
  const stackRoot = session.stackRoot!;
  const transportRoot = session.transportRoot!;
  const isCurrent = (): boolean => !session.destroyed && session.generation === generation && ownsPresentations()
    && session.isValid && session.node.isValid
    && session.boardView === boardView && session.hudView === hudView
    && session.slotView === slotView && session.toolBarView === toolBarView
    && [boardView, hudView, slotView, toolBarView].every(component => component.isValid && component.node.isValid)
    && session.playRoot === playRoot && session.stackRoot === stackRoot && session.transportRoot === transportRoot
    && [playRoot, stackRoot, transportRoot].every(node => node.isValid);
  if (!isCurrent()) return;
  session.inputLocked = true;
  board.setQueueInputAllowed(() => isCurrent() && !session.inputLocked);
  await showThemeHud(session, read, target, isCurrent);
  if (!isCurrent()) return;
  const presentation = resolveRoundPresentation(session, read.currentLevel, target?.theme.id);
  const eventBackdrop = session.round?.mode === 'weekend-order' ? session.weekendOrderArt?.background : undefined;
  await showThemeLevel(session, board, transport, isCurrent, read, presentation.gameBackground, eventBackdrop);
  if (!isCurrent()) return;
  board.setCountFont(session.boardVisualAssets?.numbers ?? null);
  transport.prepareWorkers();
  await board.resetForEntrance(read, isCurrent);
  if (!isCurrent()) return;
  const geometry = board.geometry;
  if (geometry) transport.setBoardGeometry(geometry);
  const restock = Boolean(revealRestock);
  const cargo = board.animateEntrance(restock ? presentation.nextEntrance : presentation.entrance, queenLanding);
  const queue = board.playBottomBlockEntrance(read.currentLevel, session.antCourierFrame, restock ? 0.13 : 0);
  // Set the receiver before the first reveal frame, so cart/belt boards never expose the fallback hole.
  const receiver = startDelivery?.();
  revealRestock?.();
  await Promise.all([cargo, queue, receiver]);
  // PlayState unlocks input after both the board and any hard-level notice finish.
}
