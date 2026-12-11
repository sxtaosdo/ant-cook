import { createHash, randomUUID } from 'node:crypto';
import { closeSync, existsSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readSync, realpathSync, renameSync, unlinkSync, writeFileSync, type Stats } from 'node:fs';
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { LEVEL_INDEX_PATH, RuntimeLevelCatalog } from '../../assets/Colony/scripts/application/runtimeLevelCatalog.ts';
import { PRESENTATION_THEMES, type DevelopmentLevelCatalog } from '../../assets/Colony/scripts/application/levelCatalog.ts';
import { themeLevelPath } from '../../assets/Colony/scripts/application/contentLayout.ts';
import { importDraft } from './groupsCore.ts';
import { configForDraft, prepareDraft } from './groupsView.ts';

interface Snapshot {
  catalog: DevelopmentLevelCatalog; hash: string; bytes: Buffer; identity: Stats; relativePath: string;
  document: Record<string, unknown>; levels: unknown[];
  shard?: { bytes: Buffer; hash: string; document: Record<string, unknown>; theme: typeof PRESENTATION_THEMES[number]; offset: number };
}
export interface RuntimeLevelRead { catalog: DevelopmentLevelCatalog; hash: string; relativePath: string }
export interface RuntimeLevelSave { hash: string; level: number; relativePath: string }

/** Fixed editor output. No request may choose a filesystem path or bypass the runtime parser. */
export class RuntimeLevelStore {
  public static readonly relativePath = 'assets/Colony/config/runtime-levels.json';
  public static readonly maxBytes = 8 * 1024 * 1024;
  private readonly root: string;
  private readonly rootIdentity: Stats;

  public constructor(root: string) {
    if (!isAbsolute(root) || root.split(/[\\/]/).some(part => part === '.' || part === '..')) throw new Error('Project root must be an absolute canonical directory');
    this.root = resolve(root);
    this.assertOrdinary(this.root, true);
    this.rootIdentity = lstatSync(this.root);
  }
  private static hash(bytes: Buffer): string { return createHash('sha256').update(bytes).digest('hex'); }
  private static same(a: Stats, b: Stats): boolean { return a.dev === b.dev && a.ino === b.ino; }
  private static record(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object');
    return value as Record<string, unknown>;
  }
  /** Check from the volume root, including ancestors outside the project root. */
  private assertOrdinary(path: string, directory: boolean): Stats {
    const absolute = resolve(path), volume = parse(absolute).root;
    let at = volume;
    for (const part of relative(volume, absolute).split(sep).filter(Boolean)) {
      at = join(at, part);
      const item = lstatSync(at);
      const isDirectory = at !== absolute || directory;
      if (item.isSymbolicLink() || (isDirectory ? !item.isDirectory() : !item.isFile())
        || !isDirectory && item.nlink !== 1 || realpathSync(at) !== at) {
        throw new Error('Symlinks, hard links and aliased output paths are not allowed');
      }
    }
    return lstatSync(absolute);
  }
  private assertRoot(): void {
    const now = this.assertOrdinary(this.root, true);
    if (!RuntimeLevelStore.same(now, this.rootIdentity)) throw new Error('Project root changed');
  }
  private readBytes(path: string): { bytes: Buffer; identity: Stats } {
    this.assertRoot();
    const before = this.assertOrdinary(path, false);
    if (before.size > RuntimeLevelStore.maxBytes) throw new Error('JSON exceeds 8MB');
    const fd = openSync(path, 'r');
    try {
      const opened = fstatSync(fd);
      if (!opened.isFile() || opened.nlink !== 1 || !RuntimeLevelStore.same(before, opened)
        || !RuntimeLevelStore.same(this.assertOrdinary(path, false), opened)) throw new Error('JSON file changed while opening');
      const buffer = Buffer.allocUnsafe(RuntimeLevelStore.maxBytes + 1);
      let offset = 0;
      while (offset < buffer.length) {
        const size = readSync(fd, buffer, offset, buffer.length - offset, offset);
        if (!size) break;
        offset += size;
      }
      if (offset > RuntimeLevelStore.maxBytes) throw new Error('JSON exceeds 8MB');
      const after = fstatSync(fd), pathAfter = this.assertOrdinary(path, false);
      if (after.nlink !== 1 || !RuntimeLevelStore.same(after, pathAfter) || !RuntimeLevelStore.same(before, after)
        || before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs) {
        throw new Error('JSON file changed while reading');
      }
      return { bytes: buffer.subarray(0, offset), identity: after };
    } finally { closeSync(fd); }
  }
  private load(targetLevel?: number): Snapshot {
    if (existsSync(join(this.root, LEVEL_INDEX_PATH))) return this.loadBundles(targetLevel);
    const { bytes, identity } = this.readBytes(join(this.root, RuntimeLevelStore.relativePath));
    const raw: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    const catalog = RuntimeLevelCatalog.parse(raw), document = RuntimeLevelStore.record(raw);
    if (!Array.isArray(document.levels)) throw new Error('Runtime levels are missing');
    return { catalog, hash: RuntimeLevelStore.hash(bytes), bytes, identity, document, levels: document.levels,
      relativePath: RuntimeLevelStore.relativePath };
  }
  private loadBundles(targetLevel?: number): Snapshot {
    const index = this.readBytes(join(this.root, LEVEL_INDEX_PATH));
    const decode = (bytes: Buffer): unknown => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    let catalog = RuntimeLevelCatalog.parseIndex(decode(index.bytes)), identity = index.identity;
    const levels: unknown[] = [], digests = [RuntimeLevelStore.hash(index.bytes)];
    let shard: Snapshot['shard'];
    for (const [i, theme] of PRESENTATION_THEMES.entries()) {
      const data = this.readBytes(join(this.root, themeLevelPath(theme)));
      const document = RuntimeLevelStore.record(decode(data.bytes));
      catalog = RuntimeLevelCatalog.appendTheme(catalog, document, theme);
      const offset = levels.length;
      levels.push(...document.levels as unknown[]);
      const hash = RuntimeLevelStore.hash(data.bytes);
      digests.push(hash);
      if (targetLevel !== undefined && i === Math.floor((targetLevel - 1) / 12)) {
        identity = data.identity;
        shard = { bytes: data.bytes, hash, document, theme, offset };
      }
    }
    const document = { schema: 'food-hunt-development-level-catalog-v1', levels, presentation: catalog.presentation };
    return { catalog, identity, document, levels, shard, bytes: Buffer.from(`${JSON.stringify(document, null, 2)}\n`),
      hash: RuntimeLevelStore.hash(Buffer.from(digests.join('\n'))), relativePath: LEVEL_INDEX_PATH };
  }
  public read(): RuntimeLevelRead {
    const { catalog, hash, relativePath } = this.load();
    return { catalog, hash, relativePath };
  }
  private ensureDirectory(path: string): void {
    this.assertRoot();
    const part = relative(this.root, path);
    if (!part || isAbsolute(part) || part === '..' || part.startsWith(`..${sep}`)) throw new Error('Backup directory is outside the project');
    let at = this.root;
    for (const segment of part.split(sep)) {
      at = join(at, segment);
      try { mkdirSync(at); } catch (cause) {
        if (!(cause instanceof Error) || !('code' in cause) || cause.code !== 'EEXIST') throw cause;
      }
      this.assertOrdinary(at, true);
    }
  }
  private backup(snapshot: Pick<Snapshot, 'bytes' | 'hash'>): void {
    const directory = join(this.root, 'temp', 'board-editor-backups');
    this.ensureDirectory(directory);
    const path = join(directory, `${snapshot.hash}.json`);
    if (existsSync(path)) {
      const existing = this.readBytes(path).bytes;
      if (!existing.equals(snapshot.bytes)) throw new Error('Backup conflicts with the original bytes');
      return;
    }
    const fd = openSync(path, 'wx', 0o600);
    try {
      if (!RuntimeLevelStore.same(this.assertOrdinary(path, false), fstatSync(fd))) throw new Error('Backup path changed');
      writeFileSync(fd, snapshot.bytes); fsyncSync(fd);
    } finally { closeSync(fd); }
    if (!this.readBytes(path).bytes.equals(snapshot.bytes)) throw new Error('Backup verification failed');
  }
  public save(rawDraft: unknown, expectedHash: string): RuntimeLevelSave {
    if (typeof expectedHash !== 'string' || !/^[a-f0-9]{64}$/.test(expectedHash)) throw new Error('Expected the original SHA-256');
    const serialized = JSON.stringify(rawDraft);
    if (typeof serialized !== 'string' || Buffer.byteLength(serialized) > RuntimeLevelStore.maxBytes) throw new Error('Draft JSON exceeds 8MB');
    const imported = importDraft(rawDraft), draft = prepareDraft(imported, imported.cellOrder.length > 0);
    const gameplay = configForDraft(draft);
    this.assertRoot();
    const isBundled = existsSync(join(this.root, LEVEL_INDEX_PATH));
    const theme = PRESENTATION_THEMES[Math.floor((draft.targetLevel - 1) / 12)];
    if (isBundled && !theme) throw new Error('Target level is missing');
    const relativePath = isBundled ? themeLevelPath(theme!) : RuntimeLevelStore.relativePath;
    const target = join(this.root, relativePath);
    this.assertOrdinary(target, false);
    const lockPath = join(this.root, dirname(RuntimeLevelStore.relativePath), '.runtime-levels.lock');
    let lock: number;
    try { lock = openSync(lockPath, 'wx', 0o600); } catch (cause) {
      if (cause instanceof Error && 'code' in cause && cause.code === 'EEXIST') throw new Error('Runtime levels are busy; read again before saving');
      throw cause;
    }
    const lockIdentity = fstatSync(lock);
    let temporary: string | undefined, temporaryIdentity: Stats | undefined;
    try {
      const current = this.load(draft.targetLevel);
      if (isBundled !== Boolean(current.shard) || current.hash !== expectedHash) throw new Error('Runtime levels changed; read again before saving');
      const original = current.catalog.levels[draft.targetLevel - 1];
      if (!original) throw new Error('Target level is missing');
      const originalData = RuntimeLevelStore.record(current.levels[draft.targetLevel - 1]);
      // Replace the entire gameplay projection. The shared parser omits default queueColumns=5,
      // so spreading its result over an old 3/4-column level would retain stale rules.
      const changed: Record<string, unknown> = { ...originalData, rows: gameplay.rows, columns: gameplay.columns, cells: gameplay.cells, groups: gameplay.groups,
        initialSlots: gameplay.initialSlots ?? 5, queueColumns: gameplay.queueColumns ?? 5,
        level: original.level, sourceId: original.sourceId, shape: original.shape,
        ...(original.themeId === undefined ? {} : { themeId: original.themeId, targetItemId: original.targetItemId }) };
      if (original.mosaic) {
        // Drafts contain only gameplay colors. Preserve authored shades on queue/order edits,
        // but never let old artwork cover a changed shape or misrepresent modified cargo.
        const oldColors = new Map(original.cells.map(cell => [`${cell.row}:${cell.column}`, cell.color]));
        if (gameplay.rows !== original.rows || gameplay.columns !== original.columns || gameplay.cells.length !== oldColors.size
          || gameplay.cells.some(cell => oldColors.get(`${cell.row}:${cell.column}`) !== cell.color)) delete changed.mosaic;
      }
      const shard = current.shard;
      const offset = shard?.offset ?? 0;
      const document = { ...(shard?.document ?? current.document),
        levels: current.levels.slice(offset, shard ? offset + 12 : undefined).map((item, i) => i + offset === draft.targetLevel - 1 ? changed : item) };
      if (shard) RuntimeLevelCatalog.appendTheme(current.catalog, document, shard.theme);
      else RuntimeLevelCatalog.parse(document);
      const bytes = Buffer.from(`${JSON.stringify(document, null, 2)}\n`);
      if (bytes.length > RuntimeLevelStore.maxBytes) throw new Error('Runtime JSON exceeds 8MB');
      this.backup(shard ?? current);
      temporary = join(dirname(target), `.runtime-levels-${randomUUID()}.tmp`);
      const fd = openSync(temporary, 'wx', 0o600);
      try {
        temporaryIdentity = fstatSync(fd);
        if (!RuntimeLevelStore.same(this.assertOrdinary(temporary, false), temporaryIdentity)) throw new Error('Temporary output changed');
        writeFileSync(fd, bytes); fsyncSync(fd);
      } finally { closeSync(fd); }
      const latest = this.load(draft.targetLevel);
      if (latest.hash !== expectedHash || !RuntimeLevelStore.same(latest.identity, current.identity)) throw new Error('Runtime levels changed before replacement');
      if (!this.readBytes(temporary).bytes.equals(bytes)) throw new Error('Temporary output verification failed');
      // The sibling lock serializes this writer. Final recheck also rejects external edits observed before rename.
      renameSync(temporary, target); temporary = undefined;
      const saved = this.load(draft.targetLevel), hash = RuntimeLevelStore.hash(bytes);
      if ((saved.shard?.hash ?? saved.hash) !== hash) throw new Error('Saved runtime levels could not be verified');
      return { hash: saved.hash, level: draft.targetLevel, relativePath };
    } finally {
      if (temporary && temporaryIdentity) {
        const current = this.assertOrdinary(temporary, false);
        if (RuntimeLevelStore.same(current, temporaryIdentity)) unlinkSync(temporary);
      }
      closeSync(lock);
      const currentLock = this.assertOrdinary(lockPath, false);
      if (RuntimeLevelStore.same(currentLock, lockIdentity)) unlinkSync(lockPath);
    }
  }
}
