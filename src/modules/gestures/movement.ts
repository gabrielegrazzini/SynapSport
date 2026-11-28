import type { Point } from '../../core/types';
import type { BodyPoint, CameraHand, PoseFrame } from '../sensors/camera';
import { handShape, type HandShape } from './bow';

export const ARMS = {
  left: { shoulder: 11, elbow: 13, wrist: 15, outward: 1 },
  right: { shoulder: 12, elbow: 14, wrist: 16, outward: -1 },
} as const;
export const SIDES = ['left', 'right'] as const;
export type Side = (typeof SIDES)[number];
type Direction = 'up' | 'out';
export type MovementId = `${Side}-${Direction | 'close'}`;

const WINDOW_MS = 2600;
const MAX_GAP_MS = 300;
const SETTLE_MS = 340;
const MIN_VISIBILITY = 0.6;

export function visible(point?: BodyPoint): point is BodyPoint {
  return Boolean(
    point &&
    point.visibility >= MIN_VISIBILITY &&
    point.x >= 0 &&
    point.x <= 1 &&
    point.y >= 0 &&
    point.y <= 1,
  );
}

type Sample = Point & { at: number };
type ArmHistory = {
  samples: Sample[];
  candidate?: Direction;
  latched?: Direction;
  stillSince?: number;
};

type HandHistory = { at: number; since: number; candidate: HandShape; stable?: HandShape };

function matchHands(frame: PoseFrame) {
  const matched: Partial<Record<Side, CameraHand>> = {};
  const hands = (frame.hands ?? []).filter((hand) => hand.points.length === 21);
  const used = new Set<CameraHand>();
  const pairs = hands.flatMap((hand) =>
    SIDES.flatMap((side) => {
      const wrist = frame.points[ARMS[side].wrist];
      if (!visible(wrist)) return [];
      const anchor = hand.points[0];
      const distance = Math.hypot((wrist.x - anchor.x) * frame.aspect, wrist.y - anchor.y);
      return distance <= 0.15 ? [{ hand, side, distance }] : [];
    }),
  );
  // Prima i polsi della posa, poi il lato proposto dal modello per le mani in primo piano.
  for (const { hand, side } of pairs.sort((a, b) => a.distance - b.distance)) {
    if (matched[side] || used.has(hand)) continue;
    matched[side] = hand;
    used.add(hand);
  }
  for (const hand of hands) {
    if (hand.side && !matched[hand.side] && !used.has(hand)) matched[hand.side] = hand;
  }
  return matched;
}

export class MovementDetector {
  private history: Partial<Record<Side, ArmHistory>> = {};
  private handHistory: Partial<Record<Side, HandHistory>> = {};
  private scale?: number;

  reset() {
    this.history = {};
    this.handHistory = {};
    this.scale = undefined;
  }

  observe(frame: PoseFrame) {
    const { points, timestamp, aspect } = frame;
    const detected: MovementId[] = [];
    const tracked: Side[] = [];
    const hands = matchHands(frame);
    const hasHands = Boolean(frame.hands?.length);
    const left = points[ARMS.left.shoulder];
    const right = points[ARMS.right.shoulder];
    if (visible(left) && visible(right)) {
      const span = Math.hypot((left.x - right.x) * aspect, left.y - right.y);
      if (span >= 0.09)
        this.scale = this.scale === undefined ? span : this.scale * 0.8 + span * 0.2;
    }

    for (const side of SIDES) {
      const hand = hands[side];
      if (hand && this.observeHand(side, hand, timestamp, aspect)) detected.push(`${side}-close`);
      const arm = ARMS[side];
      const shoulder = points[arm.shoulder];
      const wrist = points[arm.wrist];
      if (hand || (visible(shoulder) && visible(wrist))) tracked.push(side);
      if (!visible(shoulder) || !visible(wrist)) {
        delete this.history[side];
        continue;
      }
      const elbow = points[arm.elbow];
      const armScale = visible(elbow)
        ? Math.hypot((shoulder.x - elbow.x) * aspect, shoulder.y - elbow.y) * 1.4
        : 0.23;
      const scale = this.scale ?? Math.max(0.15, armScale);
      const displacement = {
        x: (wrist.x - shoulder.x) * aspect * arm.outward,
        y: wrist.y - shoulder.y,
      };
      const last = this.history[side]?.samples.at(-1);
      if (!last || timestamp - last.at > MAX_GAP_MS || timestamp <= last.at) {
        this.history[side] = { samples: [{ ...displacement, at: timestamp }] };
        continue;
      }

      const history = this.history[side]!;
      const current = {
        x: last.x + (displacement.x - last.x) * 0.45,
        y: last.y + (displacement.y - last.y) * 0.45,
        at: timestamp,
      };
      history.samples = history.samples.filter((sample) => timestamp - sample.at <= WINDOW_MS);

      // Una traiettoria continua produce un solo evento. Una pausa o il ritorno del polso
      // permette di riconoscere di nuovo lo stesso gesto.
      if (history.latched) {
        const step = history.latched === 'up' ? last.y - current.y : current.x - last.x;
        if (step > scale * 0.008) history.stillSince = timestamp;
        if (step < -scale * 0.024 || timestamp - (history.stillSince ?? timestamp) > SETTLE_MS) {
          history.latched = undefined;
          history.samples = [last];
        }
      }

      let direction: Direction | undefined;
      for (const sample of history.samples) {
        if (timestamp - sample.at < 100) break;
        const x = (current.x - sample.x) / scale;
        const y = (sample.y - current.y) / scale;
        if (history.latched !== 'up' && y >= 0.21 && y >= Math.abs(x) * 1.2) {
          direction = 'up';
          break;
        }
        if (history.latched !== 'out' && x >= 0.23 && x >= Math.abs(y) * 1.2) {
          direction = 'out';
          break;
        }
      }

      if (direction && direction === history.candidate) {
        detected.push(`${side}-${direction}`);
        history.latched = direction;
        history.stillSince = timestamp;
        history.samples = [];
        history.candidate = undefined;
      } else {
        history.candidate = direction;
      }
      history.samples.push(current);
    }
    return { detected, tracked, hands, hasHands };
  }

  private observeHand(side: Side, hand: CameraHand, at: number, aspect: number) {
    const points =
      hand.worldPoints?.length === 21
        ? hand.worldPoints
        : hand.points.map(({ x, y }) => ({ x: x * aspect, y }));
    const candidate = handShape(points, { useDepth: true, maxExtendedForClosed: 0 });
    const previous = this.handHistory[side];
    if (!previous || at - previous.at > MAX_GAP_MS || at <= previous.at) {
      this.handHistory[side] = { at, since: at, candidate };
      return false;
    }
    previous.at = at;
    if (candidate !== previous.candidate) {
      previous.candidate = candidate;
      previous.since = at;
      return false;
    }
    if (candidate === 'uncertain' || at - previous.since < 55 || candidate === previous.stable)
      return false;
    previous.stable = candidate;
    return candidate === 'closed';
  }
}
