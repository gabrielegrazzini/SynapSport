import { useEffect, useRef } from 'react';
import { RunnerScene, type RunnerSceneState } from './scene';

type Props = RunnerSceneState & { onError: () => void };

// Caricato con React.lazy: Three.js entra nel bundle solo quando si gioca alla corsa.
export default function Runner3D({ onError, ...state }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<RunnerScene | null>(null);
  const latest = useRef(state);
  latest.current = state;
  const fail = useRef(onError);
  fail.current = onError;
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let instance: RunnerScene;
    try {
      instance = new RunnerScene(element);
    } catch {
      fail.current();
      return;
    }
    scene.current = instance;
    instance.setState(latest.current);
    const resize = () => instance.resize(element.clientWidth, element.clientHeight);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    // Contesto WebGL perso (GPU sovraccarica): si torna al campo 2.5D.
    const lost = (event: Event) => {
      event.preventDefault();
      fail.current();
    };
    element.addEventListener('webglcontextlost', lost);
    return () => {
      observer.disconnect();
      element.removeEventListener('webglcontextlost', lost);
      instance.dispose();
      scene.current = null;
    };
  }, []);
  useEffect(() => {
    scene.current?.setState(state);
  });
  return <canvas ref={canvas} className="runner-canvas" aria-hidden="true" />;
}
