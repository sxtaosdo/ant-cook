import mk from 'mk';
import { ColonyToastView } from '../../popups/toast/script/toastView';
import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import { ColonyUtil } from '../colonyUtil';
import { ToastQueue, type ToastMessage } from './toastQueue';

export class ToastPresentation {
  private readonly active = new Map<ToastMessage, ColonyToastView>();
  private closing: Promise<void> | null = null;
  private readonly closingOwners = new Set<ColonyToastView>();
  private loading: Promise<void> = Promise.resolve();
  private readonly queue = new ToastQueue((message, complete) => { void this.open(message, complete); }, message => this.release(message));
  constructor(private readonly context: ColonySceneBootstrap) {}
  public show(text: string, type = 'feedback', object = ''): void {
    if (!this.context.destroyed && this.context.popupRoot?.isValid) this.queue.show({ text, type, object });
  }
  public clear(): void { this.queue.clear(); }
  /** Module exit must await loads and retained owners before unregistering the view. */
  public async flush(): Promise<void> { await this.loading; await this.drainClosing(); }
  private release(message: ToastMessage): void {
    const active = this.active.get(message);
    if (!active) return;
    this.active.delete(message);
    active.cancel(); this.closingOwners.add(active);
    this.restack();
    void this.drainClosing().catch(cause => console.error('Toast close failed; owner retained', cause));
  }
  private restack(): void {
    let row = this.active.size - 1;
    for (const view of this.active.values()) view.moveToRow(row--);
  }
  private drainClosing(): Promise<void> {
    if (this.closing) return this.closing;
    const task = (async (): Promise<void> => {
      for (const owner of this.closingOwners) {
        await mk.uiManage.close(owner);
        this.closingOwners.delete(owner);
      }
    })();
    this.closing = task;
    const finished = (): void => { if (this.closing === task) this.closing = null; };
    void task.then(finished, finished);
    return task;
  }
  private async open(message: ToastMessage, complete: () => void): Promise<void> {
    const generation = this.context.generation;
    const current = (): boolean => this.queue.has(message) && generation === this.context.generation && !this.context.destroyed;
    // Serialize pool claims/cleanup, not the individual on-screen lifetimes.
    const previous = this.loading;
    let releaseLoad!: () => void;
    this.loading = new Promise<void>(resolve => { releaseLoad = resolve; });
    try {
      await previous;
      await this.drainClosing();
      if (!current()) return;
      const opened = await mk.uiManage.open(ColonyToastView, { parent: this.context.popupRoot! });
      if (!(opened instanceof ColonyToastView)) throw new Error('Toast could not be opened');
      if (!current()) {
        opened.cancel(); this.closingOwners.add(opened); await this.drainClosing(); return;
      }
      this.active.set(message, opened);
      ColonyUtil.applyUiLayer(opened.node);
      opened.animate(message.text, complete);
      this.restack();
    } catch (cause) {
      console.error('Toast unavailable; failed close owners retained', cause);
      complete();
    }
    finally { releaseLoad(); }
  }
}
