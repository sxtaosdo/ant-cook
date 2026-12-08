import { Color, Graphics, Node, tween, Tween, UITransform, view } from 'cc';

export const RECEIPT_TIME_SCALE = 1.4;
const PAPER_CYCLE = 2.7;
const PAPER_COUNT = 84;
// Keep the existing receipt/coin rhythm; the continuous paper itself never blocks departure.
const OPENING_BEAT = 1.56;
const PALETTE = [[255, 204, 86], [250, 105, 109], [104, 211, 163], [87, 190, 221], [195, 137, 233]] as const;
const clamp = (n: number): number => Math.min(Math.max(n, 0), 1);
const easeOut = (t: number): number => 1 - (1 - t) ** 3;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const noise = (i: number, salt: number): number => ((i * (73 + 18 * salt) + i * i * 11 + salt * 71) % 997) / 997;
const TAU = Math.PI * 2;
const PAPERS = Array.from({ length: PAPER_COUNT }, (_, i) => {
  const ribbon = i % 4 === 0;
  return {
    birth: (i + noise(i, 1) * 0.53) * PAPER_CYCLE / PAPER_COUNT,
    lifetime: mix(1.10, 1.94, noise(i, 2)),
    lane: (i % 2 ? -1 : 1) * (i % 5 ? mix(0.29, 0.46, noise(i, 3)) : mix(0.04, 0.28, noise(i, 3))),
    breeze: (i % 3 ? -1 : 1) * mix(4, 22, noise(i, 4)),
    phase: noise(i, 5) * TAU,
    halfWidth: ribbon ? mix(2.25, 3.45, noise(i, 6)) : mix(3.5, 5.8, noise(i, 6)),
    halfLength: ribbon ? mix(10, 17, noise(i, 7)) : mix(5.5, 9, noise(i, 7)),
    turn: (i % 4 < 2 ? -1 : 1) * mix(0.38, 1.14, noise(i, 8)) * TAU,
    roll: mix(0.72, 1.55, noise(i, 9)) * TAU,
    color: PALETTE[i % PALETTE.length]!, ribbon,
  };
});

/** Owns one receipt reveal; the stamp contact is also the celebration cue. */
export class ResultSuccessEntrance {
  private stop: (() => void) | null = null;
  private celebration: Promise<void> = Promise.resolve();

  public waitForCelebration(): Promise<void> { return this.celebration; }

  public play(root: Node, icon: Node | null, seal: Node, check: Node, current: () => boolean, onStamp: () => void): Promise<void> {
    this.dispose();
    const clock = { t: 0 }, repeat = { t: 0 };
    const origin = icon?.position.clone();
    const sealOrigin = seal.position.clone();
    const checkOrigin = check.position.clone(), checkAngle = check.angle;
    const resetCheck = (): void => {
      if (check.isValid) { check.setPosition(checkOrigin); check.angle = checkAngle; }
    };
    const stampStarts = icon ? 0.32 : 0.05;
    const contact = stampStarts + 0.13, settled = contact + 0.14;
    const end = settled + OPENING_BEAT;
    let stamped = false, revealComplete = false;
    let confetti: Graphics | null = null;
    let paperStart = 0;
    let finishCelebration!: () => void;
    this.celebration = new Promise(resolve => { finishCelebration = resolve; });
    return new Promise(resolve => {
      const finish = (): void => {
        if (this.stop !== finish) return;
        this.stop = null;
        Tween.stopAllByTarget(clock);
        Tween.stopAllByTarget(repeat);
        if (icon?.isValid && origin) { icon.setPosition(origin); icon.setScale(1, 1, 1); }
        if (seal.isValid) { seal.setPosition(sealOrigin); seal.setScale(1, 1, 1); }
        resetCheck();
        if (confetti?.node.isValid) { confetti.node.active = false; confetti.node.destroy(); }
        finishCelebration();
        resolve();
      };
      const render = (): void => {
        if (!current() || !seal.isValid || !root.isValid) { finish(); return; }
        const t = clock.t;
        if (icon?.isValid && origin && t < settled) {
          const up = easeOut(clamp(t / 0.17)), fall = clamp((t - 0.17) / 0.11), rest = easeOut(clamp((t - 0.28) / 0.07));
          // Leave room for the stage number above the collection art, including stall-sized icons.
          const s = mix(mix(mix(0.20, 1.13, up), 0.96, fall * fall), 1, rest);
          const y = mix(mix(mix(-16, 12, up), -4, fall * fall), 0, rest);
          icon.setScale(s, s, 1);
          icon.setPosition(origin.x, origin.y + y, origin.z);
        }
        if (t < stampStarts) { seal.active = false; return; }
        seal.active = true;
        if (t < contact) {
          const p = clamp((t - stampStarts) / (contact - stampStarts)) ** 1.5;
          const s = mix(1.78, 0.91, p);
          seal.setScale(s, s, 1);
          seal.setPosition(sealOrigin.x + 22 * (1 - p), sealOrigin.y + 48 * (1 - p), sealOrigin.z);
        } else if (t < settled || !stamped) {
          const p = clamp((t - contact) / (settled - contact));
          const s = mix(0.91, 1, easeOut(p)) + 0.10 * Math.sin(Math.PI * p);
          seal.setScale(s, s, 1);
          seal.setPosition(sealOrigin);
          // The check shivers on impact; its surrounding seal does not jitter.
          if (check.isValid) {
            const shake = Math.sin(p * Math.PI * 4) * (1 - p) ** 2;
            check.setPosition(checkOrigin.x + 5 * shake, checkOrigin.y, checkOrigin.z);
            check.angle = checkAngle + 3 * shake;
          }
        }
        if (!stamped && t >= contact) {
          stamped = true;
          onStamp();
        }
        // Start the same stream on the first sampled shiver, not while the stamp is still falling.
        if (!confetti && t > contact) {
          paperStart = Math.min(t, settled);
          const node = new Node('VictoryConfetti');
          node.layer = root.layer; node.parent = root;
          // Keep the shade behind the paper, and the opaque receipt above it.
          const panel = root.getChildByName('ResultPanel');
          if (panel) node.setSiblingIndex(panel.getSiblingIndex());
          node.addComponent(UITransform);
          confetti = node.addComponent(Graphics);
        }
        if (confetti) this.drawConfetti(confetti, t - paperStart);
        if (t >= settled && !revealComplete) {
          revealComplete = true;
          if (icon?.isValid && origin) { icon.setScale(1, 1, 1); icon.setPosition(origin); }
          seal.setScale(1, 1, 1);
          resetCheck();
          resolve();
        }
      };
      this.stop = finish;
      render();
      if (this.stop === finish) tween(clock).to(end * RECEIPT_TIME_SCALE, { t: end }, { onUpdate: render }).call(() => {
        // Continue the same stream. Only the opening receipt beat gates departure.
        if (this.stop !== finish) return;
        finishCelebration();
        const phase = end - paperStart;
        const draw = (_target?: typeof repeat, fraction = 0): void => {
          if (!current() || !confetti?.node.isValid) { finish(); return; }
          // In Creator 3.8 a repeating .to starts the next pass at its previous end value.
          // The action's normalized progress restarts every pass regardless of that value.
          this.drawConfetti(confetti, phase + fraction * PAPER_CYCLE);
        };
        tween(repeat).to(PAPER_CYCLE * RECEIPT_TIME_SCALE, { t: PAPER_CYCLE }, { onUpdate: draw })
          .union().repeatForever().start();
      }).start();
    });
  }

  public dispose(): void { this.stop?.(); }

  private drawConfetti(art: Graphics, seconds: number): void {
    art.clear();
    const { width, height } = view.getVisibleSize();
    // Seed already-falling pieces at the stamp, then keep births evenly staggered across the loop.
    // Each piece wraps above the top only once it has already fallen out of view.
    const elapsed = (seconds + 0.74) % PAPER_CYCLE;
    const opening = mix(0.70, 1, easeOut(clamp(seconds / 0.12)));
    for (const paper of PAPERS) {
      const age = (elapsed - paper.birth + PAPER_CYCLE) % PAPER_CYCLE;
      const p = age / paper.lifetime;
      if (p >= 1) continue;
      const sway = Math.sin(age * 3.8 + paper.phase);
      const x = paper.lane * width + p * paper.breeze + sway * (9 + 0.41 * paper.halfLength);
      const y = height / 2 + 28 - p * (0.83 + 0.17 * p) * (height + 63);
      const alpha = opening * clamp((1 - p) / 0.14);
      this.paper(art, paper, x, y, p, sway, alpha);
    }
  }

  private paper(art: Graphics, paper: typeof PAPERS[number], x: number, y: number, p: number, sway: number, alpha: number): void {
    const angle = paper.phase + p * paper.turn + sway * 0.25;
    const s = Math.sin(angle), c = Math.cos(angle);
    const roll = Math.cos(p * paper.roll + paper.phase);
    const w = paper.halfWidth * (0.28 + 0.72 * Math.abs(roll)), h = paper.halfLength;
    const bend = paper.ribbon ? sway * w * 0.73 : 0;
    const shade = 0.88 + 0.12 * Math.max(0, roll);
    const [r, g, b] = paper.color;
    art.fillColor = new Color(Math.round(r * shade), Math.round(g * shade), Math.round(b * shade), Math.round(255 * alpha));
    art.moveTo(x - w*c + h*s, y - w*s - h*c);
    art.lineTo(x + w*c + h*s, y + w*s - h*c);
    if (paper.ribbon) art.lineTo(x + (w + bend)*c, y + (w + bend)*s);
    art.lineTo(x + w*c - h*s, y + w*s + h*c);
    art.lineTo(x - w*c - h*s, y - w*s + h*c);
    if (paper.ribbon) art.lineTo(x + (bend - w)*c, y + (bend - w)*s);
    art.close(); art.fill();
  }
}
