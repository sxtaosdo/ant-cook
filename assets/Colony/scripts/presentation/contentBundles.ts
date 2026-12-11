import { SpriteFrame, type Asset, type Constructor } from 'cc';
import { contentSourcePath } from '../application/contentLayout';
import mk from 'mk';
import { registeredAntContent, type AntContent, type AntContentKind, type ContentByKind } from '../application/contentRegistry';

export function antBundleName(kind: AntContentKind, id: string): string {
  return `ant-${kind}-${id}`;
}

const loads = new Map<string, Promise<AntContent>>();

/** Bundle names are data. Creator loads the script entry, which registers against the core contract. */
export async function loadAntContent<K extends AntContentKind, I extends ContentByKind<K>['id']>(kind: K, id: I): Promise<Extract<ContentByKind<K>, { id: I }> extends never ? ContentByKind<K> : Extract<ContentByKind<K>, { id: I }>> {
  const name = antBundleName(kind, id);
  let pending = loads.get(name);
  if (!pending) {
    pending = (async () => {
      if (!await mk.bundle.load(name)) throw new Error(`内容包未加载：${name}`);
      const registration = registeredAntContent(kind, id);
      if (!registration) throw new Error(`内容包未注册：${name}`);
      return registration;
    })();
    loads.set(name, pending);
  }
  try { return await pending as Extract<ContentByKind<K>, { id: I }>; }
  catch (cause) { if (loads.get(name) === pending) loads.delete(name); throw cause; }
}

/** Existing asset owners still control retention. Paths in the core retain their original MK routing. */
export async function contentAsset<T extends Asset>(path: string, type: Constructor<T>, owner: Parameters<typeof mk.asset.get>[2]): Promise<T | null> {
  const source = contentSourcePath(path);
  const leaf = /^assets\/AntContent\/(themes|queens|events)\/([a-z-]+)\/(.+)$/.exec(source);
  if (!leaf) return mk.asset.get(`db://${source}`, type, owner);
  const [, group, id, relative] = leaf;
  const kind = group!.slice(0, -1) as AntContentKind;
  await loadAntContent(kind, id! as AntContent['id']);
  return mk.asset.get(relative!, type, owner, { bundleStr: antBundleName(kind, id!) });
}

export function contentAssetPath(content: AntContent, key: string): string {
  // Shared art may point inward to Colony, never sideways at another leaf.
  if (key.startsWith('assets/Colony/') && !key.includes('..')) return key;
  if (key.startsWith('/') || key.includes(':') || key.split('/').includes('..') || key.startsWith('assets/')) throw new Error(`非法内容资源键：${key}`);
  return `assets/AntContent/${content.kind}s/${content.id}/${key}`;
}

export async function loadThemeBackdrop(id: ContentByKind<'theme'>['id'], owner: Parameters<typeof mk.asset.get>[2]): Promise<SpriteFrame | null> {
  const theme = await loadAntContent('theme', id);
  return contentAsset(contentAssetPath(theme, theme.backdrop), SpriteFrame, owner);
}

export async function loadThemeRail(id: ContentByKind<'theme'>['id'], owner: Parameters<typeof mk.asset.get>[2]): Promise<SpriteFrame | null> {
  const theme = await loadAntContent('theme', id);
  return contentAsset(contentAssetPath(theme, theme.railArt), SpriteFrame, owner);
}
