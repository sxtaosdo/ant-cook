import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { ToastQueue, type ToastMessage } from '../../assets/Colony/scripts/presentation/toastQueue';

const message = (text: string, object = 'social'): ToastMessage => ({ type: 'notice', object, text });

function queueFixture() {
  const shown: string[] = [], retired: string[] = [], callbacks: Array<() => void> = [];
  const queue = new ToastQueue((item, done) => { shown.push(item.text); callbacks.push(done); }, item => retired.push(item.text));
  return { queue, shown, callbacks, retired };
}

test('distinct toasts start without waiting; a fifth evicts just the oldest', () => {
  const f = queueFixture();
  for (const text of ['a', 'b', 'c', 'd', 'e']) f.queue.show(message(text));
  assert.deepEqual(f.shown, ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(f.retired, ['a']);
  f.callbacks[0]!(); f.callbacks[2]!(); f.callbacks[2]!();
  assert.deepEqual(f.retired, ['a', 'c']);
});

test('deduplicates by type, object and text; clear retires all and stale callbacks cannot retire reused keys', () => {
  const f = queueFixture();
  f.queue.show(message(' ')); f.queue.show(message('a')); f.queue.show(message('a')); f.queue.show(message('a', 'other'));
  assert.deepEqual(f.shown, ['a', 'a']);
  f.queue.clear(); f.queue.show(message('a')); f.callbacks[0]!();
  assert.deepEqual(f.retired, ['a', 'a']);
  f.callbacks[2]!(); assert.deepEqual(f.retired, ['a', 'a', 'a']);
});

function presenterFixture() {
  const opens: Array<(view: View) => void> = [], live = new Set<View>(), displays: View[] = [], errors: unknown[][] = [];
  let failClose = false;
  class View {
    text = ''; row = -1; cancelled = false; done = () => {};
    cancel() { this.cancelled = true; }
    animate(text: string, done: () => void) { this.text = text; this.done = done; displays.push(this); }
    moveToRow(row: number) { this.row = row; }
  }
  const mk = { uiManage: {
    open: () => new Promise<View>(resolve => opens.push(view => { live.add(view); resolve(view); })),
    close: async (view: View) => { if (failClose) throw Error('close failed'); live.delete(view); },
  } };
  type Presenter = { show(text: string): void; clear(): void; flush(): Promise<void>; closingOwners: Set<View> };
  const context = { destroyed: false, generation: 1, popupRoot: { isValid: true } };
  const presenterExports = {} as { ToastPresentation: new (ctx: typeof context) => Presenter };
  const source = readFileSync(new URL('../../assets/Colony/scripts/presentation/toastPresentation.ts', import.meta.url), 'utf8');
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports: presenterExports, console: { error: (...args: unknown[]) => errors.push(args) }, require: (name: string) => name === 'mk' ? { default: mk }
      : name === './toastQueue' ? { ToastQueue } : name.endsWith('/toastView') ? { ColonyToastView: View }
      : { ColonyUtil: { applyUiLayer() {} } } });
  const presenter = new presenterExports.ToastPresentation(context);
  const flush = () => new Promise<void>(resolve => setImmediate(resolve));
  async function openNext() { await flush(); const view = new View(); opens.shift()!(view); await flush(); return view; }
  return { presenter, context, opens, displays, errors, live, View, flush, openNext, fail: (value: boolean) => { failClose = value; } };
}

async function verifyStackOwnership() {
  const f = presenterFixture();
  f.presenter.show('first'); f.presenter.show('second'); f.presenter.show('third');
  const first = await f.openNext(), second = await f.openNext(), third = await f.openNext();
  assert.deepEqual(f.displays.map(v => [v.text, v.row]), [['first', 2], ['second', 1], ['third', 0]]);
  assert.equal(f.live.size, 3);
  second.done(); await f.flush(); assert.equal(f.live.size, 2);
  assert.equal(first.row, 1); assert.equal(third.row, 0); assert.equal(f.displays.length, 3);
  f.presenter.clear(); await f.presenter.flush(); assert.equal(f.live.size, 0);
  assert.ok(first.cancelled && second.cancelled && third.cancelled);
}
test('simultaneous owners stack upward and compact after any one expires without restarting the others', verifyStackOwnership);

test('late MK load closes before the next page can open a toast', async () => {
  const f = presenterFixture(); f.presenter.show('old'); await f.flush();
  f.presenter.clear(); f.context.generation++; f.presenter.show('new'); await f.flush();
  assert.equal(f.opens.length, 1);
  const old = await f.openNext(); assert.equal(old.cancelled, true); assert.equal(f.live.size, 0);
  await f.openNext(); assert.deepEqual(f.displays.map(v => v.text), ['new']);
});

test('failed close retains its exact owner and blocks new opens until a successful retry', async () => {
  const f = presenterFixture(); f.presenter.show('old'); const old = await f.openNext();
  f.fail(true); f.presenter.clear(); await f.flush();
  await assert.rejects(f.presenter.flush(), /close failed/);
  f.presenter.show('blocked'); await f.flush();
  assert.equal(f.opens.length, 0); assert.equal(f.live.size, 1);
  assert.equal(f.presenter.closingOwners.has(old), true);
  f.fail(false); f.presenter.show('restored'); await f.flush(); assert.equal(f.live.size, 0);
  await f.openNext(); old.done(); await f.flush();
  assert.equal(f.live.size, 1); assert.equal(f.displays.at(-1)!.text, 'restored');
  f.presenter.clear(); await f.presenter.flush(); assert.equal(f.live.size, 0);
});

test('late loaded owner survives failed cancellation close and can be drained on module exit', async () => {
  const f = presenterFixture(); f.presenter.show('late'); await f.flush();
  f.presenter.clear(); f.context.generation++; f.fail(true);
  const old = await f.openNext();
  assert.equal(f.displays.length, 0); assert.equal(f.presenter.closingOwners.has(old), true);
  await assert.rejects(f.presenter.flush(), /close failed/);
  f.fail(false); await f.presenter.flush();
  assert.equal(f.live.size, 0); assert.equal(f.presenter.closingOwners.size, 0);
});
