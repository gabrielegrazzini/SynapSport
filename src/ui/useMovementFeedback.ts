import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Point } from '../core/types';
import { ARMS, visible, type MovementId, type Side } from '../modules/gestures/movement';
import type { CameraHand, PoseFrame } from '../modules/sensors/camera';
import { cameraPointProjector } from './movementOverlay';

const FOLLOW_THROUGH_MS = 165;
const MAX_FOLLOW_THROUGH_MS = 380;
const WRIST_STEP = 0.006;
const FLIGHT_MS = 570;

type Direction = 'up' | 'out' | 'close';
type Result = { combined: boolean; at: number };
type Reading = {
  id: MovementId;
  side: Side;
  direction: Direction;
  aspect: number;
  result: Result;
};
type Trajectory = Reading & { origin: Point };
type PendingMovement = { timer: number; deadline: number; reading: Trajectory };

function animateIcon(
  layer: HTMLDivElement,
  canvas: HTMLCanvasElement,
  target: HTMLElement,
  reading: Trajectory,
) {
  const glyph = target.querySelector('svg');
  const frame = canvas.getBoundingClientRect();
  const slot = target.getBoundingClientRect();
  if (!glyph || !frame.width || !frame.height || !slot.width) return;

  const box = layer.getBoundingClientRect();
  const project = cameraPointProjector(frame.width, frame.height, reading.aspect);
  const projected = project(reading.origin);
  const from = { x: frame.left - box.left + projected.x, y: frame.top - box.top + projected.y };
  const to = { x: slot.left - box.left + slot.width / 2, y: slot.top - box.top + slot.height / 2 };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const token = document.createElement('div');
  if (typeof token.animate !== 'function') return;
  token.className = 'movement-flying-icon';
  token.dataset.gesture = reading.direction;
  token.dataset.movement = reading.id;
  token.append(glyph.cloneNode(true));
  layer.append(token);

  const at = (x: number, y: number, lift: number, scale: number, angle = 0) =>
    `translate3d(${from.x + dx * x}px, ${from.y + dy * y + lift}px, 0) translate(-50%, -50%) scale(${scale}) rotate(${angle}deg)`;
  const animation = token.animate(
    [
      { offset: 0, transform: at(0, 0, 0, 0.48, -12) },
      { offset: 0.19, transform: at(0.04, 0.04, -16, 1.08, -8) },
      { offset: 0.54, transform: at(0.42, 0.4, -28, 1, 7) },
      { offset: 0.82, transform: at(0.87, 0.81, -9, 0.82, 3) },
      { offset: 1, transform: at(1, 1, 0, slot.width / token.offsetWidth) },
    ],
    { duration: FLIGHT_MS, easing: 'cubic-bezier(.28,.22,.32,1)', fill: 'both' },
  );
  const remove = () => token.remove();
  void animation.finished.then(remove, remove);
  return animation;
}

export function useMovementFeedback(canvas: RefObject<HTMLCanvasElement | null>) {
  const [results, setResults] = useState<Partial<Record<MovementId, Result>>>({});
  const layer = useRef<HTMLDivElement>(null);
  const targets = useRef<Partial<Record<MovementId, HTMLSpanElement>>>({});
  const pending = useRef(new Map<MovementId, PendingMovement>());
  const flights = useRef(new Map<MovementId, { animation: Animation; reading: Reading }>());

  const fillSlot = useCallback(({ id, result }: Reading) => {
    setResults((previous) =>
      previous[id] && previous[id].at > result.at ? previous : { ...previous, [id]: result },
    );
  }, []);

  const launch = useCallback(
    (reading: Trajectory) => {
      const { id } = reading;
      const previous = flights.current.get(id);
      if (previous) {
        previous.animation.cancel();
        flights.current.delete(id);
        fillSlot(previous.reading);
      }
      const target = targets.current[id];
      const animation =
        layer.current && canvas.current && target
          ? animateIcon(layer.current, canvas.current, target, reading)
          : undefined;
      if (!animation) {
        fillSlot(reading);
        return;
      }
      flights.current.set(id, { animation, reading });
      void animation.finished.then(
        () => {
          if (flights.current.get(id)?.animation === animation) {
            flights.current.delete(id);
            fillSlot(reading);
          }
        },
        () => {},
      );
    },
    [canvas, fillSlot],
  );

  const scheduleLaunch = useCallback(
    (entry: PendingMovement, delay: number) => {
      window.clearTimeout(entry.timer);
      entry.timer = window.setTimeout(() => {
        pending.current.delete(entry.reading.id);
        launch(entry.reading);
      }, delay);
    },
    [launch],
  );

  const followWrists = useCallback(
    ({ points, aspect }: PoseFrame) => {
      for (const entry of pending.current.values()) {
        const { reading } = entry;
        const arm = ARMS[reading.side];
        const wrist = points[arm.wrist];
        if (!visible(wrist)) continue;
        const progress =
          reading.direction === 'up'
            ? reading.origin.y - wrist.y
            : (wrist.x - reading.origin.x) * arm.outward;
        if (progress <= 0) continue;
        reading.origin = wrist;
        reading.aspect = aspect;
        const remaining = entry.deadline - performance.now();
        if (progress >= WRIST_STEP && remaining > 0)
          scheduleLaunch(entry, Math.min(FOLLOW_THROUGH_MS, remaining));
      }
    },
    [scheduleLaunch],
  );

  const showGesture = useCallback(
    (
      id: MovementId,
      frame: PoseFrame,
      hands: Partial<Record<Side, CameraHand>>,
      combined: boolean,
      reducedMotion: boolean,
    ) => {
      const [side, direction] = id.split('-') as [Side, Direction];
      const reading: Reading = {
        id,
        side,
        direction,
        aspect: frame.aspect,
        result: { combined, at: frame.timestamp },
      };
      const wrist = frame.points[ARMS[side].wrist];
      const origin =
        direction === 'close' ? hands[side]?.points[9] : visible(wrist) ? wrist : undefined;
      if (
        reducedMotion ||
        !origin ||
        origin.x < 0 ||
        origin.x > 1 ||
        origin.y < 0 ||
        origin.y > 1
      ) {
        fillSlot(reading);
        return;
      }

      const trajectory = { ...reading, origin };
      if (direction === 'close') {
        launch(trajectory);
        return;
      }

      // Tieni l’estremo raggiunto finché il polso avanza, con un limite per gesti lunghi.
      const previous = pending.current.get(id);
      if (previous) {
        window.clearTimeout(previous.timer);
        fillSlot(previous.reading);
      }
      const entry = {
        timer: 0,
        reading: trajectory,
        deadline: performance.now() + MAX_FOLLOW_THROUGH_MS,
      };
      pending.current.set(id, entry);
      scheduleLaunch(entry, FOLLOW_THROUGH_MS);
    },
    [fillSlot, launch, scheduleLaunch],
  );

  const stop = useCallback(
    (fill: boolean) => {
      for (const { timer, reading } of pending.current.values()) {
        window.clearTimeout(timer);
        if (fill) fillSlot(reading);
      }
      pending.current.clear();
      for (const { animation, reading } of flights.current.values()) {
        animation.cancel();
        if (fill) fillSlot(reading);
      }
      flights.current.clear();
    },
    [fillSlot],
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onResize = () => stop(true);
    const onMotion = () => {
      if (media.matches) stop(true);
    };
    window.addEventListener('resize', onResize);
    media.addEventListener('change', onMotion);
    return () => {
      window.removeEventListener('resize', onResize);
      media.removeEventListener('change', onMotion);
      stop(false);
    };
  }, [stop]);

  const reset = () => {
    stop(false);
    setResults({});
  };

  return { results, layer, targets, followWrists, showGesture, stop, reset };
}
