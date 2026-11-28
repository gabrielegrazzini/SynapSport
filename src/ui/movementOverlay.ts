import type { Point } from '../core/types';
import { ARMS, SIDES, visible, type Side } from '../modules/gestures/movement';
import { POSE_CONNECTIONS, type PoseFrame } from '../modules/sensors/camera';

export const TRAIL_MS = 520;
export type WristTrails = Record<Side, (Point & { timestamp: number })[]>;

export function drawMovementOverlay(
  canvas: HTMLCanvasElement,
  frame: PoseFrame | null,
  trails: WristTrails,
  band: { side: Side; activity: number } | null,
  now: number,
) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx || !width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelsWide = Math.round(width * ratio);
  const pixelsHigh = Math.round(height * ratio);
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
    canvas.width = pixelsWide;
    canvas.height = pixelsHigh;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (!frame || now - frame.timestamp > 350) return;

  // Stesse proporzioni del video in modalità contain, con le coordinate specchiate.
  const videoWidth = Math.min(width, height * frame.aspect);
  const videoHeight = videoWidth / frame.aspect;
  const left = (width - videoWidth) / 2;
  const top = (height - videoHeight) / 2;
  const project = (p: Point) => ({
    x: left + (1 - p.x) * videoWidth,
    y: top + p.y * videoHeight,
  });
  const { points } = frame;
  const line = (a: Point, b: Point) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  const dot = (p: Point, radius: number) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
  };
  ctx.lineCap = 'round';

  for (const [from, to] of POSE_CONNECTIONS) {
    const a = points[from];
    const b = points[to];
    if (!visible(a) || !visible(b)) continue;
    const p = project(a);
    const q = project(b);
    ctx.strokeStyle = 'rgba(9,17,48,.55)';
    ctx.lineWidth = 4.5;
    line(p, q);
    ctx.strokeStyle = 'rgba(209,237,255,.9)';
    ctx.lineWidth = 1.75;
    line(p, q);
  }

  for (const side of SIDES) {
    const trail = trails[side];
    ctx.lineWidth = 3;
    for (let i = 1; i < trail.length; i++) {
      const fade = Math.max(0, 1 - (now - trail[i].timestamp) / TRAIL_MS);
      ctx.strokeStyle = `rgba(255, 211, 62, ${fade * 0.92})`;
      line(project(trail[i - 1]), project(trail[i]));
    }
  }

  points.forEach((point, index) => {
    if (!visible(point)) return;
    const wrist = index === ARMS.left.wrist || index === ARMS.right.wrist;
    dot(project(point), wrist ? 5.5 : 2.75);
    ctx.fillStyle = wrist ? '#ffdb54' : '#b6e1ff';
    ctx.strokeStyle = '#101b43';
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
  });

  const wrist = band && points[ARMS[band.side].wrist];
  if (!band || !wrist || !visible(wrist)) return;
  const point = project(wrist);
  const mint = '#91f3d6';
  ctx.strokeStyle = '#101b43';
  ctx.lineWidth = 5;
  dot(point, 12);
  ctx.stroke();
  ctx.strokeStyle = mint;
  ctx.lineWidth = 2.5;
  dot(point, 12);
  ctx.stroke();
  if (band.activity > 0) {
    ctx.strokeStyle = `rgba(145,243,214,${0.25 + band.activity * 0.55})`;
    ctx.lineWidth = 2;
    dot(point, 17 + band.activity * 8);
    ctx.stroke();
  }

  const label = 'SynapBand';
  ctx.font = '800 14px "Nunito Sans", system-ui, sans-serif';
  const labelWidth = Math.ceil(ctx.measureText(label).width) + 26;
  const labelX = Math.max(
    8,
    Math.min(
      width - labelWidth - 8,
      point.x < width * 0.58 ? point.x + 28 : point.x - labelWidth - 28,
    ),
  );
  const labelY = Math.max(8, Math.min(height - 37, point.y - 42));
  ctx.strokeStyle = mint;
  ctx.lineWidth = 1.5;
  line(point, { x: labelX + labelWidth / 2, y: labelY + 15 });
  ctx.beginPath();
  ctx.roundRect(labelX, labelY, labelWidth, 29, 8);
  ctx.fillStyle = '#102641';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = mint;
  ctx.textBaseline = 'middle';
  ctx.fillText(label, labelX + 13, labelY + 15);
}
