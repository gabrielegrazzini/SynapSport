import { useEffect, useRef } from 'react';
import type { Sensors } from '../modules/sensors/useSensors';

// Collegamenti tra i 33 punti di MediaPipe Pose (viso, busto, braccia, gambe).
const CONNECTIONS: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 7],
  [0, 4],
  [4, 5],
  [5, 6],
  [6, 8],
  [9, 10],
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [11, 13],
  [13, 15],
  [15, 17],
  [15, 19],
  [15, 21],
  [17, 19],
  [12, 14],
  [14, 16],
  [16, 18],
  [16, 20],
  [16, 22],
  [18, 20],
  [23, 25],
  [25, 27],
  [27, 29],
  [29, 31],
  [27, 31],
  [24, 26],
  [26, 28],
  [28, 30],
  [30, 32],
  [28, 32],
];
// Spalla, gomito e polso del braccio che controlla il gioco.
const ARM = { left: [11, 13, 15], right: [12, 14, 16] } as const;
const MIN_VISIBILITY = 0.5;

/**
 * Riquadro webcam in partita, con lo scheletro trovato da MediaPipe disegnato sopra.
 * Il braccio usato per giocare è in giallo. Il video resta sul dispositivo.
 */
export function CameraPip({ sensors }: { sensors: Sensors }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = sensors.camera;
  useEffect(() => {
    if (video.current) video.current.srcObject = sensors.stream;
  }, [sensors.stream]);
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const c = canvas.current;
      const v = video.current;
      const ctx = c?.getContext('2d');
      if (!c || !v || !ctx) return;
      const width = c.clientWidth * devicePixelRatio;
      const height = c.clientHeight * devicePixelRatio;
      if (c.width !== width || c.height !== height) {
        c.width = width;
        c.height = height;
      }
      ctx.clearRect(0, 0, width, height);
      const points = camera.latestLandmarks();
      if (!points) return;
      // Il video riempie il riquadro con object-fit: cover: stessi calcoli per i punti.
      const vw = v.videoWidth || 640;
      const vh = v.videoHeight || 480;
      const scale = Math.max(width / vw, height / vh);
      const ox = (width - vw * scale) / 2;
      const oy = (height - vh * scale) / 2;
      const at = (i: number) => ({
        x: ox + points[i].x * vw * scale,
        y: oy + points[i].y * vh * scale,
      });
      const visible = (i: number) => (points[i]?.visibility ?? 0) >= MIN_VISIBILITY;
      const arm: readonly number[] = ARM[camera.arm];
      const isArm = (a: number, b: number) => arm.includes(a) && arm.includes(b);
      const unit = Math.max(1.5, width / 160);
      ctx.lineCap = 'round';
      for (const [a, b] of CONNECTIONS) {
        if (!visible(a) || !visible(b)) continue;
        const p = at(a);
        const q = at(b);
        ctx.strokeStyle = isArm(a, b) ? '#ffca08' : 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = isArm(a, b) ? unit * 2.2 : unit;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
      points.forEach((_, i) => {
        if (!visible(i)) return;
        const p = at(i);
        const tracked = arm.includes(i);
        ctx.fillStyle = tracked ? '#ffca08' : '#009ff3';
        ctx.strokeStyle = '#11154f';
        ctx.lineWidth = unit * 0.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, tracked ? unit * 2.4 : unit * 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [camera]);
  if (sensors.source !== 'camera' || !sensors.stream) return null;
  return (
    <figure className="camera-pip" aria-label="Webcam con i punti del corpo riconosciuti">
      <div className="camera-pip-frame">
        <video ref={video} autoPlay muted playsInline aria-hidden="true" />
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <figcaption className={sensors.frame.valid ? 'ok' : 'warn'}>
        <span className="status-dot" />
        {sensors.frame.valid ? 'Ti vedo' : 'Cerca il braccio'}
      </figcaption>
    </figure>
  );
}
