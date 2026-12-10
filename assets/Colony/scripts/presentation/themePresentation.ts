import { SpriteFrame } from 'cc';
import mk from 'mk';
import type { ColonyReadModel } from '../application/contracts';
import type { themeForLevel } from '../application/operationalLevels';
import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import type { BoardPresentation } from './boardPresentation';
import type { TransportPresentation } from './transportPresentation';
import { PRESENTATION_THEMES, presentationBackgroundPath, resolveLevelPresentation, type LevelPresentationOptions } from '../application/levelPresentationConfig';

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

/** Every main and daily board uses the approved first-level presentation. */
async function showThemeLevel(
  session: ColonySceneBootstrap,
  board: BoardPresentation,
  transport: TransportPresentation,
  isCurrent: () => boolean,
  level: number,
  background: NonNullable<LevelPresentationOptions['gameBackground']>,
): Promise<void> {
  const boardView = session.boardView!;
  const span = session.round?.mode === 'main' && [2, 6, 7].includes(level) ? 544 : 584;
  const loadFrame = async (path: string): Promise<SpriteFrame> => {
    const frame = await mk.asset.get(`db://${path}`, SpriteFrame, boardView.node);
    if (!isCurrent()) throw new Error('Theme presentation superseded');
    if (!frame) throw new Error(`Missing theme image: ${path}`);
    return frame;
  };
  try {
    const art = session.boardVisualAssets;
    const nightMarket = (): SpriteFrame | Promise<SpriteFrame> => art?.nightMarket ?? loadFrame(presentationBackgroundPath('night-market'));
    const [cellFrame, mosaicFrame, backgroundFrame, cardFrame] = await Promise.all([
      art?.cell ?? loadFrame('assets/Colony/art/toy-market/ui/r04/gameplay/cargo-cell.png'),
      art?.mosaic ?? loadFrame('assets/Colony/art/toy-market/ui/r04/gameplay/mosaic-cell.png').catch(() => null),
      background === 'night-market' ? Promise.resolve(nightMarket()).then(frame => ({ frame, cover: false }))
        : loadFrame(presentationBackgroundPath(background)).then(frame => ({ frame, cover: true })).catch(async error => {
          if (!isCurrent()) throw error;
          return { frame: await nightMarket(), cover: false };
        }),
      art?.stack ?? loadFrame('assets/Colony/art/toy-market/ui/r07/number-card-neutral.png'),
    ]);
    if (!isCurrent()) return;
    board.setSquareTile(mosaicFrame ?? cellFrame, span, boardView.mosaicPixelSize);
    transport.setSquareTile(cellFrame);
    boardView.setFirstLevelSkin(backgroundFrame.frame, backgroundFrame.cover);
    session.toolBarView!.setFirstLevelSkin(true);
    board.setStackTile(cardFrame);
    board.setStackChain(session.stackChainFrame);
  } catch (error) {
    if (!isCurrent()) return;
    console.error('Failed to load gameplay art; using serialized cell visuals', error);
    board.setSquareTile(session.cellFrame!, span, boardView.mosaicPixelSize);
    transport.setSquareTile(session.cellFrame!);
    boardView.setThemeLayers(null);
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
  const presentation = resolveLevelPresentation(session.catalog?.presentation, read.currentLevel, target?.theme.id);
  await showThemeLevel(session, board, transport, isCurrent, read.currentLevel, presentation.gameBackground);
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
