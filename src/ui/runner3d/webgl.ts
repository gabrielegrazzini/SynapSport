/** WebGL disponibile? Controllato una sola volta, senza caricare Three.js. */
let webgl: boolean | null = null;
export function supportsWebGL() {
  if (webgl !== null) return webgl;
  try {
    const canvas = document.createElement('canvas');
    webgl = !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    webgl = false;
  }
  return webgl;
}
