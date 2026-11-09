import type { Point } from '../../core/types';

// The game consumes normalized aim + release only. It knows nothing about quizzes or sensors.
export const TARGETS = [
  { answer: true, x: 0.28, y: 0.46, radiusX: 0.16, radiusY: 0.27 },
  { answer: false, x: 0.72, y: 0.46, radiusX: 0.16, radiusY: 0.27 },
] as const;
export function hitTest(point: Point): boolean | null {
  return (
    TARGETS.find(
      (t) => ((point.x - t.x) / t.radiusX) ** 2 + ((point.y - t.y) / t.radiusY) ** 2 <= 1,
    )?.answer ?? null
  );
}
export interface GameInput {
  aim: Point;
  release: boolean;
  enabled: boolean;
}
export interface GameResult {
  answer: boolean | null;
}
