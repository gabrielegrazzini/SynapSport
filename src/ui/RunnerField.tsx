import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { MousePointer2, Volume2 } from 'lucide-react';
import type { Point } from '../core/types';
import { gateDepth, laneX, project, VIEW, type Lane } from '../modules/games/runner';
import { supportsWebGL } from './runner3d/webgl';
import '../runner.css';

const Runner3D = lazy(() => import('./runner3d/Runner3D'));

type Props = {
  lane: Lane;
  /** 0 = porta all'orizzonte, 1 = porta al bivio. */
  progress: number;
  enabled: boolean;
  running: boolean;
  manual: boolean;
  inputLabel: string;
  movementHint: string;
  reducedMotion: boolean;
  color: string;
  streak: number;
  gateLimit: number;
  outcome: 'fail' | 'finish' | null;
  /** Cambia a ogni porta superata: fa partire il "+punti". */
  passKey: number | null;
  points: number;
  /** Testo della domanda in campo, mostrato nel riquadro in alto. */
  question: string;
  /** Cambia a ogni nuova domanda: fa rientrare il riquadro. */
  questionKey: number;
  onSpeak: () => void;
  onAim: (p: Point) => void;
};

const CX = VIEW.width / 2;
const DASH_SPACING = 2.2;
const DASHES = 9;
const POSTS = 6;
const POST_SPACING = 3.4;

export function RunnerField({
  lane,
  progress,
  enabled,
  running,
  manual,
  inputLabel,
  movementHint,
  reducedMotion,
  color,
  streak,
  gateLimit,
  outcome,
  passKey,
  points,
  question,
  questionKey,
  onSpeak,
  onAim,
}: Props) {
  // 3D quando il browser lo supporta e le animazioni non sono ridotte; altrimenti campo 2.5D.
  const [webgl, setWebgl] = useState(supportsWebGL);
  const show3d = webgl && !reducedMotion;
  const travel = useTravel(running && !reducedMotion && !show3d);
  const cursor = useRef(lane);
  cursor.current = lane;
  useEffect(() => {
    if (!enabled || !manual) return;
    const onKey = (event: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT|BUTTON/.test((event.target as HTMLElement)?.tagName)) return;
      const targets: Record<string, number> = { ArrowLeft: 0.25, ArrowRight: 0.75, ArrowUp: 0.5 };
      if (event.key in targets) {
        event.preventDefault();
        onAim({ x: targets[event.key], y: 0.5 });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, manual, onAim]);

  // Con animazioni ridotte la porta avanza a scatti di un decimo, senza scorrimento continuo.
  const shown = reducedMotion ? Math.floor(progress * 10) / 10 : progress;
  const gate = project(gateDepth(shown));
  const waiting = enabled && progress >= 1 && lane === null;
  const runnerX = laneX(lane) * VIEW.width;
  const far = project(40);
  const landscape = (
    <svg
      className="landscape"
      viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="runner-sky" x2="0" y2="1">
          <stop stopColor="#cdeeff" />
          <stop offset="1" stopColor="#f3fbff" />
        </linearGradient>
        <linearGradient id="runner-fade" x2="0" y2="1">
          <stop stopColor="#fff" stopOpacity=".55" />
          <stop offset=".35" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width={VIEW.width} height={VIEW.height} fill="url(#runner-sky)" />
      <circle cx="742" cy="64" r="30" fill="#ffdc54" />
      <g fill="#fff" opacity=".8">
        <path d="M110 74c-4-24 32-33 44-14 19-9 37 2 38 14z" />
        <path d="M520 46c2-22 27-26 37-11 12-6 27-1 29 11z" />
      </g>
      <path d="M0 160Q120 96 250 150Q380 92 500 146Q660 86 900 150V200H0Z" fill="#c9edb2" />
      <rect y={VIEW.horizon} width={VIEW.width} height={VIEW.height} fill="#a6df86" />
      <path
        d={`M0 ${VIEW.horizon + 20}Q300 ${VIEW.horizon + 2} ${CX} ${VIEW.horizon + 8}Q620 ${VIEW.horizon + 14} 900 ${VIEW.horizon + 4}V${VIEW.height}H0Z`}
        fill="#8ed66c"
        opacity=".55"
      />
      {/* Corsie: sinistra VERO, destra FALSO. */}
      <polygon
        className={`lane-surface lane-true ${lane === true ? 'chosen' : ''}`}
        points={`${CX - far.halfWidth},${far.y} ${CX},${far.y} ${CX},${VIEW.height} ${CX - 430},${VIEW.height}`}
      />
      <polygon
        className={`lane-surface lane-false ${lane === false ? 'chosen' : ''}`}
        points={`${CX},${far.y} ${CX + far.halfWidth},${far.y} ${CX + 430},${VIEW.height} ${CX},${VIEW.height}`}
      />
      <polygon
        points={`${CX - far.halfWidth},${far.y} ${CX + far.halfWidth},${far.y} ${CX + 430},${VIEW.height} ${CX - 430},${VIEW.height}`}
        fill="url(#runner-fade)"
      />
      <g fill="#ffffff" opacity=".9">
        {Array.from({ length: DASHES }, (_, i) => {
          const z =
            1 +
            ((((i * DASH_SPACING - travel) % (DASHES * DASH_SPACING)) + DASHES * DASH_SPACING) %
              (DASHES * DASH_SPACING));
          const a = project(z);
          const b = project(z + 0.9);
          const w = 7 * a.scale;
          const wb = 7 * b.scale;
          return (
            <polygon
              key={i}
              points={`${CX - w},${a.y} ${CX + w},${a.y} ${CX + wb},${b.y} ${CX - wb},${b.y}`}
            />
          );
        })}
      </g>
      {Array.from({ length: POSTS }, (_, i) => {
        const z =
          1.2 +
          ((((i * POST_SPACING - travel) % (POSTS * POST_SPACING)) + POSTS * POST_SPACING) %
            (POSTS * POST_SPACING));
        const p = project(z);
        const colors = ['#ffca08', '#009ff3', '#ff625b', '#40c438'];
        return [-1, 1].map((side) => {
          const x = CX + side * p.halfWidth * 1.12;
          const h = 90 * p.scale;
          return (
            <g key={`${i}-${side}`} opacity={Math.min(1, p.scale * 4)}>
              <rect
                x={x - 2.5 * p.scale}
                y={p.y - h}
                width={5 * p.scale}
                height={h}
                fill="#ffffff"
              />
              <path
                d={`M${x} ${p.y - h}l${side * -34 * p.scale} ${10 * p.scale}l${side * 34 * p.scale} ${10 * p.scale}z`}
                fill={colors[(i + (side > 0 ? 2 : 0)) % colors.length]}
              />
            </g>
          );
        });
      })}
      <Gate gate={gate} lane={lane} outcome={outcome} />
      <Runner x={runnerX} color={color} fallen={outcome === 'fail'} />
    </svg>
  );
  return (
    <div
      className={`archery-field runner-field ${show3d ? 'runner-3d' : ''} ${enabled ? 'active' : ''} ${reducedMotion ? 'still' : ''} ${running ? 'running' : ''} ${outcome ? `outcome-${outcome}` : ''}`}
      role="group"
      aria-label="Pista della corsa al bivio"
      tabIndex={0}
      onPointerMove={(e) => {
        if (!manual || !enabled || e.pointerType === 'touch') return;
        const r = e.currentTarget.getBoundingClientRect();
        onAim({ x: (e.clientX - r.left) / r.width, y: 0.5 });
      }}
    >
      {show3d ? (
        <Suspense fallback={landscape}>
          <Runner3D
            lane={lane}
            progress={progress}
            running={running}
            color={color}
            outcome={outcome}
            passKey={passKey}
            onError={() => setWebgl(false)}
          />
        </Suspense>
      ) : (
        landscape
      )}
      <div className="field-badge">
        <span className="status-dot" />
        {inputLabel}
      </div>
      <div key={`question-${questionKey}`} className="runner-question">
        <div className="runner-question-head">
          <span className="runner-question-label">LA DOMANDA · Senza fretta</span>
          <span className="runner-question-count" aria-live="polite">
            PORTE <b>{`${streak}/${gateLimit}`}</b>
          </span>
        </div>
        <div className="runner-question-line">
          <h2>{question}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Leggi domanda e risposte"
            onClick={(event) => {
              event.stopPropagation();
              onSpeak();
            }}
          >
            <Volume2 size={20} />
          </button>
        </div>
      </div>
      <div className="lane-labels" aria-hidden="true">
        <span className={`lane-label true ${lane === true ? 'chosen' : ''}`}>← VERO ✓</span>
        <span className={`lane-label false ${lane === false ? 'chosen' : ''}`}>FALSO × →</span>
      </div>
      {passKey !== null && (
        <div key={`pass-${passKey}`} className="runner-pass" aria-hidden="true">
          +{points}
        </div>
      )}
      {outcome && (
        <div className={`runner-outcome ${outcome}`} aria-hidden="true">
          {outcome === 'fail' ? 'Ops!' : 'Traguardo!'}
        </div>
      )}
      <div className={`field-caption ${waiting ? 'waiting' : ''}`} role="status">
        <MousePointer2 size={14} />
        {!enabled
          ? 'La pista ti aspetta. Ogni movimento conta.'
          : waiting
            ? 'Sei al bivio: scegli una corsia, ti aspettiamo.'
            : manual
              ? 'Frecce o mouse: sinistra VERO, destra FALSO. Vale la corsia al bivio.'
              : `${movementHint} Sinistra VERO, destra FALSO. Vale la corsia al bivio.`}
      </div>
    </div>
  );
}

function useTravel(active: boolean) {
  const [travel, setTravel] = useState(0);
  useEffect(() => {
    if (!active) return;
    let id = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // Velocità visiva costante: lo scenario scorre, il tempo di scelta lo decide il profilo.
      setTravel((t) => (t + Math.min(100, now - last) * 0.0045) % 1000);
      last = now;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [active]);
  return travel;
}

function Gate({
  gate,
  lane,
  outcome,
}: {
  gate: ReturnType<typeof project>;
  lane: Lane;
  outcome: Props['outcome'];
}) {
  const s = gate.scale;
  const w = gate.halfWidth * 0.94;
  const h = 300 * s;
  const top = gate.y - h;
  const gap = 10 * s;
  const door = (answer: boolean) => {
    const x0 = answer ? CX - w : CX + gap;
    const width = w - gap;
    return (
      <g
        className={`gate-door ${answer ? 'door-true' : 'door-false'} ${lane === answer ? 'chosen' : ''} ${outcome === 'fail' && lane === answer ? 'wrong' : ''}`}
      >
        <rect x={x0} y={top + 34 * s} width={width} height={h - 34 * s} rx={16 * s} />
        <text
          x={x0 + width / 2}
          y={top + h * 0.52}
          fontSize={Math.max(10, 70 * s)}
          textAnchor="middle"
          dominantBaseline="middle"
        >
          {answer ? 'VERO' : 'FALSO'}
        </text>
        <text
          x={x0 + width / 2}
          y={top + h * 0.78}
          fontSize={Math.max(10, 60 * s)}
          textAnchor="middle"
          dominantBaseline="middle"
        >
          {answer ? '✓' : '×'}
        </text>
      </g>
    );
  };
  return (
    <g className="gate" opacity={Math.min(1, 0.35 + s * 3)}>
      <ellipse cx={CX} cy={gate.y} rx={w * 1.05} ry={12 * s} fill="#2c6b2a" opacity=".18" />
      {door(true)}
      {door(false)}
      <rect x={CX - w - 12 * s} y={top} width={14 * s} height={h} rx={5 * s} fill="#11154f" />
      <rect x={CX + w - 2 * s} y={top} width={14 * s} height={h} rx={5 * s} fill="#11154f" />
      <rect
        x={CX - w - 18 * s}
        y={top - 8 * s}
        width={(w + 18 * s) * 2}
        height={30 * s}
        rx={10 * s}
        fill="#ffca08"
      />
      <circle
        cx={CX}
        cy={top + 7 * s}
        r={22 * s}
        fill="#ffffff"
        stroke="#11154f"
        strokeWidth={4 * s}
      />
      <text
        x={CX}
        y={top + 8 * s}
        fontSize={Math.max(8, 26 * s)}
        fontWeight="900"
        fill="#11154f"
        textAnchor="middle"
        dominantBaseline="middle"
      >
        ?
      </text>
    </g>
  );
}

/** Corridore visto di spalle. Figura originale, colorata con il colore del profilo. */
function Runner({ x, color, fallen }: { x: number; color: string; fallen: boolean }) {
  return (
    <g className="runner-move" style={{ transform: `translateX(${x}px)` }}>
      <g transform="translate(0 36) scale(0.85)">
        <g className={`runner ${fallen ? 'fallen' : ''}`}>
          <ellipse cx="0" cy="430" rx="44" ry="9" fill="#2c6b2a" opacity=".22" />
          <g className="leg leg-left">
            <rect x="-20" y="360" width="16" height="58" rx="8" fill="#2b3a78" />
            <rect
              x="-24"
              y="410"
              width="24"
              height="14"
              rx="7"
              fill="#ffffff"
              stroke="#11154f"
              strokeWidth="2"
            />
          </g>
          <g className="leg leg-right">
            <rect x="4" y="360" width="16" height="58" rx="8" fill="#2b3a78" />
            <rect
              x="0"
              y="410"
              width="24"
              height="14"
              rx="7"
              fill="#ffffff"
              stroke="#11154f"
              strokeWidth="2"
            />
          </g>
          <g className="arm arm-left">
            <rect x="-44" y="300" width="17" height="56" rx="8.5" fill={color} />
            <circle cx="-35.5" cy="358" r="8" fill="#f2b48c" />
          </g>
          <g className="arm arm-right">
            <rect x="27" y="300" width="17" height="56" rx="8.5" fill={color} />
            <circle cx="35.5" cy="358" r="8" fill="#f2b48c" />
          </g>
          <path d="M-33 304q0-14 14-14h38q14 0 14 14v62h-66z" fill={color} />
          <path d="M-33 352h66v14h-66z" fill="#000" opacity=".12" />
          <path d="M-20 296q20 22 40 0" fill="none" stroke="#fff" strokeWidth="3" opacity=".7" />
          {/* Di spalle: si vedono capelli, orecchie e collo, nessun viso. */}
          <rect x="-9" y="282" width="18" height="16" rx="6" fill="#e3a27c" />
          <circle cx="-26" cy="270" r="6.5" fill="#f2b48c" />
          <circle cx="26" cy="270" r="6.5" fill="#f2b48c" />
          <circle cx="0" cy="266" r="27" fill="#3b2418" />
          <path
            d="M-18 252q18-14 36 0"
            fill="none"
            stroke="#5a3826"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </g>
      </g>
    </g>
  );
}
