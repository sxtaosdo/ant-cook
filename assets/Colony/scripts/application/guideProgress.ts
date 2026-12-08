// Older saves still carry a four-segment marker; the new coach never resumes its story steps.
export interface GuideProgress { status: 'pending' | 'done' | 'skipped'; segment: number }
export function isGuideProgress(value: unknown): value is GuideProgress {
  const g = value as GuideProgress | null;
  return Boolean(g && typeof g === 'object' && Number.isInteger(g.segment) && g.segment >= 0 &&
    (g.status === 'done' ? g.segment === 4 : ['pending', 'skipped'].includes(g.status) && g.segment < 4));
}
