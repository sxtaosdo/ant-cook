export interface ToastMessage { type: string; object: string; text: string }

/** Keeps at most four distinct messages in flight, newest at the bottom of the stack. */
export class ToastQueue {
  private readonly visible = new Map<string, ToastMessage>();
  constructor(private readonly start: (message: ToastMessage, complete: () => void) => void,
    private readonly retire: (message: ToastMessage) => void) {}
  public show(message: ToastMessage): void {
    if (!message.text.trim()) return;
    const key = this.key(message);
    if (this.visible.has(key)) return;
    if (this.visible.size === 4) {
      const oldest: string = this.visible.keys().next().value!;
      this.finish(oldest, this.visible.get(oldest)!);
    }
    const item = { ...message };
    this.visible.set(key, item);
    this.start(item, () => this.finish(key, item));
  }
  public has(message: ToastMessage): boolean { return this.visible.get(this.key(message)) === message; }
  public clear(): void {
    const items = Array.from(this.visible.values());
    this.visible.clear();
    for (const item of items) this.retire(item);
  }
  private key(item: ToastMessage): string { return JSON.stringify([item.type, item.object, item.text]); }
  private finish(key: string, item: ToastMessage): void {
    if (this.visible.get(key) !== item) return;
    this.visible.delete(key);
    this.retire(item);
  }
}
