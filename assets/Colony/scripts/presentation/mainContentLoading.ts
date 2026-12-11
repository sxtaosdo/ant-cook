import { assetManager, JsonAsset } from 'cc';
import { PREVIEW } from 'cc/env';
import { RuntimeLevelCatalog, LEVEL_INDEX_PATH } from '../application/runtimeLevelCatalog';
import type { DevelopmentLevelCatalog, ThemeId } from '../application/levelCatalog';
import { themeForLevel } from '../application/operationalLevels';
import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import { contentAsset, contentAssetPath, loadAntContent } from './contentBundles';

/** Revalidate only imported JSON on a Preview reload, never global browser or asset cache settings. */
async function readAntJson(path: string, session: ColonySceneBootstrap): Promise<unknown> {
  const imported = await contentAsset(path, JsonAsset, session.node);
  if (session.destroyed) return;
  if (!imported) throw new Error(`关卡JSON未加载：${path}`);
  if (!PREVIEW) return imported.json;
  return new Promise<unknown>((resolve, reject) => {
    assetManager.loadAny({ uuid: imported.uuid }, { reloadAsset: true, cacheAsset: false, xhrHeader: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' } }, (error: Error | null, value: unknown) => {
      if (error) reject(new Error(`关卡JSON加载失败：${error.message}`));
      else if (!(value instanceof JsonAsset)) reject(new Error('关卡JSON资源类型无效'));
      else resolve(value.json);
    });
  });
}

export async function loadMainIndex(session: ColonySceneBootstrap): Promise<void> {
  const raw = await readAntJson(LEVEL_INDEX_PATH, session);
  if (!session.destroyed) session.catalog = RuntimeLevelCatalog.parseIndex(raw);
}

export async function loadMainTheme(session: ColonySceneBootstrap, id: ThemeId, anyLevel: number): Promise<DevelopmentLevelCatalog | undefined> {
  if (!session.catalog || session.destroyed) return undefined;
  if (session.catalog.levels[anyLevel - 1]?.themeId === id) return session.catalog;
  const content = await loadAntContent('theme', id);
  if (session.destroyed) return undefined;
  const raw = await readAntJson(contentAssetPath(content, content.levels), session);
  if (!session.catalog || session.destroyed) return undefined;
  session.catalog = RuntimeLevelCatalog.appendTheme(session.catalog, raw, id);
  return session.catalog;
}

export async function loadMainLevel(session: ColonySceneBootstrap, level: number): Promise<DevelopmentLevelCatalog | undefined> {
  const id = themeForLevel(level)?.theme.id;
  if (!id) throw new Error('关卡不存在');
  return loadMainTheme(session, id, level);
}
