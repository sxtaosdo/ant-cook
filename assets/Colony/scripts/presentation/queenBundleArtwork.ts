import { SpriteFrame, Texture2D } from 'cc';
import type { QueenContent } from '../application/contentRegistry';
import { queenFor, type QueenId } from '../application/supplyCatalog';
import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import { contentAsset, contentAssetPath, loadAntContent } from './contentBundles';

interface QueenArtwork { content: QueenContent; portrait: SpriteFrame | null }
const flights = new WeakMap<ColonySceneBootstrap, Map<QueenId, Promise<QueenArtwork>>>();

/** Imported artwork and generated texture frames belong to the scene, not the module registry. */
export async function loadQueenArtwork(session: ColonySceneBootstrap, id: QueenId): Promise<QueenArtwork | undefined> {
  let active = flights.get(session);
  if (!active) { active = new Map(); flights.set(session, active); }
  let pending = active.get(id);
  if (!pending) {
    pending = (async () => {
      const content = await loadAntContent('queen', id);
      const config = queenFor(id)!;
      const path = contentAssetPath(content, content.portraitPath(config.portrait));
      if (session.destroyed) return { content, portrait: null };
      if (config.portraitImport === 'frame') return { content, portrait: await contentAsset(path, SpriteFrame, session.node) };
      const texture = await contentAsset(path, Texture2D, session.node);
      if (!texture || session.destroyed) return { content, portrait: null };
      const portrait = new SpriteFrame(); portrait.texture = texture;
      session.generatedQueenFrames.add(portrait);
      return { content, portrait };
    })();
    active.set(id, pending);
  }
  try {
    const art = await pending;
    if (!art.portrait && active.get(id) === pending) active.delete(id);
    return session.destroyed ? undefined : art;
  } catch (cause) {
    if (active.get(id) === pending) active.delete(id);
    if (!session.destroyed) console.warn(`Queen artwork unavailable (${id})`, cause);
    return undefined;
  }
}
