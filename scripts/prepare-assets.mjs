import { mkdir, cp, readFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
await mkdir(`${root}public/vendor/vision`, { recursive: true });
await cp(`${root}node_modules/@mediapipe/tasks-vision/wasm`, `${root}public/vendor/vision`, {
  recursive: true,
});
await mkdir(`${root}public/models`, { recursive: true });
for (const asset of [
  {
    file: 'pose_landmarker_lite.task',
    pin: 'pose-model.sha256',
    path: 'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  },
  {
    file: 'hand_landmarker.task',
    pin: 'hand-model.sha256',
    path: 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  },
]) {
  const modelPath = `${root}public/models/${asset.file}`;
  const url = `https://storage.googleapis.com/mediapipe-models/${asset.path}`;
  const checksumPath = `${root}scripts/${asset.pin}`;
  const expected = (await readFile(checksumPath, 'utf8')).trim();
  if (!/^[a-f0-9]{64}$/.test(expected))
    throw new Error('Pin SHA-256 del modello mancante o non valido.');
  let bytes;
  try {
    bytes = await readFile(modelPath);
  } catch {
    /* download below */
  }
  const digest = (data) => createHash('sha256').update(data).digest('hex');
  if (!bytes || digest(bytes) !== expected) {
    execFileSync(
      'curl',
      [
        '--fail',
        '--location',
        '--retry',
        '2',
        '--max-time',
        '120',
        '--output',
        `${modelPath}.download`,
        url,
      ],
      { stdio: 'inherit' },
    );
    bytes = await readFile(`${modelPath}.download`);
    if (digest(bytes) !== expected)
      throw new Error('Checksum del modello non valido. Asset rifiutato.');
    await rename(`${modelPath}.download`, modelPath);
  }
}
console.log('Asset MediaPipe locali pronti (WASM + modelli verificati).');
