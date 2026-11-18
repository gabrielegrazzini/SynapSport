import { useEffect, useRef } from 'react';
import { Crosshair, MousePointer2 } from 'lucide-react';
import { TARGETS } from '../modules/games/archery';
import type { Point } from '../core/types';

type Props = {
  aim: Point;
  enabled: boolean;
  reducedMotion: boolean;
  manual: boolean;
  inputLabel: string;
  movementHint: string;
  shot: { point: Point; id: number } | null;
  onAim: (p: Point) => void;
  onTarget: (answer: boolean) => void;
  onRelease: () => void;
  dwellProgress: number;
};
export function ArcheryField({
  aim,
  enabled,
  manual,
  inputLabel,
  movementHint,
  shot,
  onAim,
  onTarget,
  onRelease,
  reducedMotion,
  dwellProgress,
}: Props) {
  const field = useRef<HTMLDivElement>(null);
  const cursor = useRef(aim);
  cursor.current = aim;
  useEffect(() => {
    if (!enabled || !manual) return;
    const onKey = (event: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT|BUTTON/.test((event.target as HTMLElement)?.tagName)) return;
      const deltas: Record<string, Point> = {
        ArrowLeft: { x: -0.025, y: 0 },
        ArrowRight: { x: 0.025, y: 0 },
        ArrowUp: { x: 0, y: -0.025 },
        ArrowDown: { x: 0, y: 0.025 },
      };
      if (deltas[event.key]) {
        event.preventDefault();
        const d = deltas[event.key];
        onAim({
          x: Math.max(0, Math.min(1, cursor.current.x + d.x)),
          y: Math.max(0, Math.min(1, cursor.current.y + d.y)),
        });
      }
      if (event.code === 'Space' && !event.repeat) {
        event.preventDefault();
        onRelease();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, manual, onAim, onRelease]);
  return (
    <div
      ref={field}
      className={`archery-field ${enabled ? 'active' : ''} ${reducedMotion ? 'still' : ''}`}
      role="group"
      aria-label="Campo di tiro con l’arco"
      tabIndex={0}
      onPointerMove={(e) => {
        if (!manual || !enabled || e.pointerType === 'touch') return;
        const r = e.currentTarget.getBoundingClientRect();
        onAim({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
      }}
    >
      <svg
        className="landscape"
        viewBox="0 0 900 440"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="sky" x2="0" y2="1">
            <stop stopColor="#dff3ff" />
            <stop offset="1" stopColor="#f6fcff" />
          </linearGradient>
        </defs>
        <rect width="900" height="440" fill="url(#sky)" />
        <circle cx="733" cy="77" r="34" fill="#ffdc54" />
        <g fill="#fff" opacity=".75">
          <path d="M95 88c-4-25 33-35 45-15 20-9 38 2 39 15z" />
          <path d="M490 55c2-24 28-28 39-12 12-6 28-1 30 12z" />
        </g>
        <path d="M0 302Q130 191 280 288Q402 181 544 278Q710 170 900 272V440H0Z" fill="#c9edb2" />
        <path d="M0 338Q177 260 344 330Q510 250 690 320Q820 266 900 309V440H0Z" fill="#b0e593" />
        <path d="M0 382Q260 311 475 367Q667 326 900 363V440H0Z" fill="#8ed66c" />
        <path d="M394 440l51-87h22l53 87" fill="#e5f4bf" opacity=".6" />
        <g stroke="#539e46" strokeWidth="3" strokeLinecap="round" opacity=".7">
          <path d="M54 359v-11m-6 7 6 4 6-4M840 350v-12m-5 7 5 5 5-5M120 395v-10m-5 5 5 5 4-5M768 402v-12m-5 6 5 6 5-6" />
        </g>
      </svg>
      <div className="field-badge">
        <span className="status-dot" />
        {inputLabel}
      </div>
      <div className="field-distance">
        TIRO CON L’ARCO <span>01</span>
      </div>
      {TARGETS.map((target) => (
        <button
          key={String(target.answer)}
          type="button"
          className={`target target-${target.answer ? 'true' : 'false'}`}
          style={{ left: `${target.x * 100}%`, top: `${target.y * 100}%` }}
          disabled={!enabled || !manual}
          aria-label={`Mira a ${target.answer ? 'VERO' : 'FALSO'}`}
          onClick={(event) => {
            event.stopPropagation();
            onTarget(target.answer);
          }}
        >
          <span className="target-post" />
          <span className="target-face">
            <span className="ring ring-1">
              <span className="ring ring-2">
                <span className="ring ring-3">
                  <span className="ring ring-4">
                    <span className="bullseye" />
                  </span>
                </span>
              </span>
            </span>
          </span>
          <span className="target-label">
            {target.answer ? 'VERO' : 'FALSO'}
            <span>{target.answer ? '✓' : '×'}</span>
          </span>
        </button>
      ))}
      {enabled && (
        <div
          className="aim"
          aria-hidden="true"
          style={{ left: `${aim.x * 100}%`, top: `${aim.y * 100}%` }}
        >
          <Crosshair size={36} />
          {dwellProgress > 0 && (
            <svg viewBox="0 0 44 44">
              <circle
                cx="22"
                cy="22"
                r="20"
                fill="none"
                stroke="var(--yellow)"
                strokeWidth="3"
                strokeDasharray={`${dwellProgress * 125.6} 126`}
                transform="rotate(-90 22 22)"
              />
            </svg>
          )}
        </div>
      )}
      {shot && (
        <div
          key={shot.id}
          className="arrow-impact"
          style={{ left: `${shot.point.x * 100}%`, top: `${shot.point.y * 100}%` }}
          aria-hidden="true"
        >
          <span>➶</span>
        </div>
      )}
      <div className="field-ground-line" />
      <div className="field-caption">
        <MousePointer2 size={14} />
        {enabled
          ? manual
            ? 'Muovi il mirino. Scegli un bersaglio e scocca.'
            : movementHint
          : 'Il campo ti aspetta. Ogni movimento conta.'}
      </div>
    </div>
  );
}
