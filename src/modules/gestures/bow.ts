import { clamp, type Point } from '../../core/types';

export type HandShape = 'open' | 'closed' | 'uncertain';
export type BowFrame = {
  timestamp: number;
  front: Point;
  rear: Point;
  draw: number;
  hand: HandShape;
};
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
type FingerPoint = Point & { z?: number };

// Finger extension is relative to palm/finger lengths, not the size of the image.
export function handShape(
  points: FingerPoint[],
  { useDepth = false, maxExtendedForClosed = 1 } = {},
): HandShape {
  const depth = (point: FingerPoint) => (useDepth ? (point.z ?? 0) : 0);
  const fingerDistance = (a: FingerPoint, b: FingerPoint) =>
    Math.hypot(a.x - b.x, a.y - b.y, depth(a) - depth(b));
  if (points.length !== 21 || points.some((p) => !Number.isFinite(p.x + p.y + depth(p))))
    return 'uncertain';
  let extended = 0;
  for (const base of [5, 9, 13, 17]) {
    const a = points[base],
      b = points[base + 1],
      tip = points[base + 3];
    const ux = a.x - b.x,
      uy = a.y - b.y,
      uz = depth(a) - depth(b),
      vx = tip.x - b.x,
      vy = tip.y - b.y,
      vz = depth(tip) - depth(b);
    const cosine =
      (ux * vx + uy * vy + uz * vz) /
      Math.max(1e-8, Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz));
    if (cosine < -0.75 && fingerDistance(tip, points[0]) > fingerDistance(b, points[0]) * 1.15)
      extended++;
  }
  return extended >= 3 ? 'open' : extended <= maxExtendedForClosed ? 'closed' : 'uncertain';
}

/** Select distinct hands by their proximity to the pose wrists, avoiding handedness mirroring. */
export function bowFrame(
  pose: (Point & { visibility?: number })[],
  hands: Point[][],
  arm: 'left' | 'right',
  timestamp: number,
): BowFrame | null {
  if (pose.length < 25 || hands.length !== 2 || hands.some((h) => h.length !== 21)) return null;
  const frontIndex = arm === 'left' ? 15 : 16,
    rearIndex = arm === 'left' ? 16 : 15;
  if ([11, 12, frontIndex, rearIndex].some((i) => (pose[i].visibility ?? 0) < 0.65)) return null;
  const direct = distance(hands[0][0], pose[frontIndex]) + distance(hands[1][0], pose[rearIndex]);
  const reverse = distance(hands[1][0], pose[frontIndex]) + distance(hands[0][0], pose[rearIndex]);
  if (Math.abs(direct - reverse) < 0.04) return null;
  const front = hands[direct < reverse ? 0 : 1],
    rear = hands[direct < reverse ? 1 : 0];
  if (distance(front[0], pose[frontIndex]) > 0.18 || distance(rear[0], pose[rearIndex]) > 0.18)
    return null;
  const span = distance(pose[11], pose[12]);
  const separation = distance(front[0], rear[0]);
  return {
    timestamp,
    front: front[0],
    rear: rear[0],
    draw: separation < 0.06 ? 0 : clamp((separation / Math.max(0.12, span)) * 0.75),
    hand: handShape(rear),
  };
}

export class BowRelease {
  private closedSince: number | null = null;
  private openSince: number | null = null;
  private armed = false;
  private last = -1;
  reset() {
    this.closedSince = null;
    this.openSince = null;
    this.armed = false;
    this.last = -1;
  }
  update(
    frame: BowFrame | null,
    now: number,
    enabled: boolean,
    holdMs: number,
    threshold: number,
  ): boolean {
    if (
      !enabled ||
      !frame ||
      now - frame.timestamp > 250 ||
      frame.timestamp > now ||
      frame.draw < threshold ||
      frame.hand === 'uncertain'
    ) {
      this.reset();
      return false;
    }
    if (frame.timestamp <= this.last) return false;
    this.last = frame.timestamp;
    if (frame.hand === 'closed') {
      this.openSince = null;
      this.closedSince ??= frame.timestamp;
      this.armed = frame.timestamp - this.closedSince >= holdMs;
    } else {
      if (!this.armed) {
        this.closedSince = null;
        return false;
      }
      this.openSince ??= frame.timestamp;
      if (frame.timestamp - this.openSince >= 100) {
        this.reset();
        return true;
      }
    }
    return false;
  }
}
