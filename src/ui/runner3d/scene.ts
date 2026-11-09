import * as THREE from 'three';
import { laneX, type Lane } from '../../modules/games/runner';

// Scena 3D della Corsa al bivio. Riceve lo stesso stato del campo 2.5D e lo disegna: non decide
// risposte, punti o turni. Il corridore resta fermo in z, è il mondo a scorrere verso la camera.

export type RunnerSceneState = {
  lane: Lane;
  /** 0 = porta lontana, 1 = porta al bivio. */
  progress: number;
  running: boolean;
  color: string;
  outcome: 'fail' | 'finish' | null;
  passKey: number | null;
};

const BRAND = {
  navy: '#11154f',
  primary: '#006bb6',
  sky: '#009ff3',
  yellow: '#ffca08',
  green: '#40c438',
  coral: '#ff625b',
  red: '#c93b35',
};
const LANE_COLORS = {
  true: '#a9d8ff',
  trueChosen: '#3fa9f5',
  false: '#ffc2bd',
  falseChosen: '#ff7a71',
};
const LANE_SPREAD = 6; // (0.3 − 0.5) × 6 = −1.2: centro della corsia VERO
const ROAD_HALF = 2.4;
const GATE_FAR = 44;
const GATE_NEAR = 2.4;
const LOOP = 64;
const SPEED = 7; // unità al secondo: velocità visiva dello scenario, non il tempo per scegliere

const worldX = (lane: Lane) => (laneX(lane) - 0.5) * LANE_SPREAD;
const damp = (current: number, target: number, rate: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-rate * dt));
// Posizione ciclica: gli oggetti escono dietro la camera e rientrano all'orizzonte.
const loopZ = (base: number, travel: number) =>
  ((((base + travel) % LOOP) + LOOP) % LOOP) - (LOOP - 10);

function toonGradient() {
  const data = new Uint8Array([90, 170, 255]);
  const texture = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function canvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context) draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return {
    texture,
    canvas,
    redraw: () => {
      if (!context) return;
      context.clearRect(0, 0, width, height);
      draw(context);
      texture.needsUpdate = true;
    },
  };
}

const FONT = "'Nunito Sans', 'Segoe UI', Arial, sans-serif";

function panelPainter(answer: boolean) {
  return (c: CanvasRenderingContext2D) => {
    const { width: w, height: h } = c.canvas;
    c.fillStyle = answer ? BRAND.primary : BRAND.red;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffffff22';
    c.fillRect(0, 0, w, h * 0.12);
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 ${h * 0.25}px ${FONT}`;
    c.fillText(answer ? 'VERO' : 'FALSO', w / 2, h * 0.42);
    c.font = `900 ${h * 0.3}px ${FONT}`;
    c.fillText(answer ? '✓' : '×', w / 2, h * 0.74);
  };
}

type Gate = {
  group: THREE.Group;
  frames: Record<'true' | 'false', THREE.Mesh>;
  panels: Record<'true' | 'false', THREE.Mesh>;
};

type Runner = {
  root: THREE.Group;
  body: THREE.Group;
  legs: [THREE.Group, THREE.Group];
  arms: [THREE.Group, THREE.Group];
  shirt: THREE.MeshToonMaterial;
};

export class RunnerScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(52, 2, 0.1, 160);
  private clock = new THREE.Clock();
  private gradient = toonGradient();
  private frame = 0;
  private travel = 0;
  private phase = 0;
  private fallTime = 0;
  private cheerTime = 0;
  private state: RunnerSceneState = {
    lane: null,
    progress: 0,
    running: false,
    color: '#7654a0',
    outcome: null,
    passKey: null,
  };
  private scrolling: { object: THREE.Object3D; base: number }[] = [];
  private lanes: Record<'true' | 'false', THREE.MeshToonMaterial>;
  private gate: Gate;
  private ghost: Gate;
  private ghostActive = false;
  private gateZ = -GATE_FAR;
  private runner: Runner;
  private confetti: THREE.InstancedMesh;
  private particles: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; s: number }[] = [];
  private confettiTime = 0;
  private textures: { redraw: () => void }[] = [];
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'low-power',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.buildSky();
    this.buildLights();
    this.lanes = this.buildGround();
    this.buildScenery();
    this.gate = this.buildGate();
    this.ghost = this.buildGate();
    this.ghost.group.visible = false;
    this.runner = this.buildRunner();
    this.confetti = this.buildConfetti();
    this.setCamera(2);
    // Il font del marchio può arrivare dopo la prima texture: ridisegna i cartelli.
    void document.fonts?.ready.then(
      () => !this.disposed && this.textures.forEach((t) => t.redraw()),
    );
    this.loop();
  }

  setState(next: RunnerSceneState) {
    const previous = this.state;
    if (next.passKey !== null && next.passKey !== previous.passKey) this.passGate();
    if (next.outcome === 'fail' && previous.outcome !== 'fail') this.fallTime = 0;
    if (next.outcome === 'finish' && previous.outcome !== 'finish') {
      this.cheerTime = 0;
      this.burst(new THREE.Vector3(0, 2.2, this.gateZ));
    }
    if (next.color !== previous.color) this.runner.shirt.color.set(next.color);
    this.state = next;
  }

  resize(width: number, height: number) {
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.setCamera(width / height);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((m) => {
        if (!m) return;
        Object.values(m).forEach((v) => v instanceof THREE.Texture && v.dispose());
        m.dispose();
      });
    });
    this.gradient.dispose();
    (this.scene.background as THREE.Texture | null)?.dispose();
    this.renderer.dispose();
  }

  private setCamera(aspect: number) {
    this.camera.aspect = aspect;
    // Su schermi stretti la camera si allarga e arretra: entrambe le corsie restano visibili.
    const narrow = aspect < 1.4;
    this.camera.fov = narrow ? 64 : 50;
    this.camera.position.set(0, narrow ? 3.3 : 3.4, narrow ? 6.4 : 7.2);
    this.camera.lookAt(0, narrow ? 1.3 : 1.0, narrow ? -9 : -8);
    this.camera.updateProjectionMatrix();
  }

  private toon(color: string, extra: THREE.MeshToonMaterialParameters = {}) {
    return new THREE.MeshToonMaterial({ color, gradientMap: this.gradient, ...extra });
  }

  private mesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    shadow = true,
  ) {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }

  private buildSky() {
    const sky = canvasTexture(4, 256, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#7cc8f7');
      g.addColorStop(0.55, '#c9ecff');
      g.addColorStop(1, '#eef9ff');
      c.fillStyle = g;
      c.fillRect(0, 0, 4, 256);
    });
    this.scene.background = sky.texture;
    this.scene.fog = new THREE.Fog('#dcf1fc', 26, 70);
    const sun = new THREE.Mesh(
      new THREE.CircleGeometry(4, 40),
      new THREE.MeshBasicMaterial({ color: '#ffdc54', fog: false }),
    );
    sun.position.set(22, 22, -90);
    this.scene.add(sun);
    const cloud = new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false });
    [
      [-26, 18, -80, 1.4],
      [6, 24, -95, 1.8],
      [34, 15, -75, 1.1],
      [-48, 26, -100, 1.6],
    ].forEach(([x, y, z, s]) => {
      const group = new THREE.Group();
      [
        [0, 0, 2.2],
        [2.4, -0.3, 1.7],
        [-2.3, -0.4, 1.6],
        [1, 1.1, 1.6],
      ].forEach(([cx, cy, r]) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), cloud);
        puff.position.set(cx, cy, 0);
        puff.scale.z = 0.4;
        group.add(puff);
      });
      group.position.set(x, y, z);
      group.scale.setScalar(s);
      this.scene.add(group);
    });
  }

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight('#e6f6ff', '#7cc35c', 1.6));
    const sun = new THREE.DirectionalLight('#fff1d2', 2.4);
    sun.position.set(5, 10, 6);
    sun.target.position.set(0, 0, -4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const s = sun.shadow.camera;
    s.left = -7;
    s.right = 7;
    s.top = 8;
    s.bottom = -8;
    s.near = 1;
    s.far = 40;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun, sun.target);
  }

  private buildGround() {
    const grass = this.mesh(new THREE.PlaneGeometry(260, 260), this.toon('#8fd66c'), false);
    grass.rotation.x = -Math.PI / 2;
    this.scene.add(grass);
    // Colline sullo sfondo, nei verdi del marchio.
    [
      [-40, -95, 30, '#a6df86'],
      [10, -110, 42, '#b9e89d'],
      [55, -92, 28, '#a6df86'],
      [-80, -120, 40, '#c9edb2'],
    ].forEach(([x, z, r, color]) => {
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(r as number, 24, 12),
        this.toon(color as string, { fog: false }),
      );
      hill.position.set(x as number, -(r as number) * 0.62, z as number);
      hill.scale.y = 0.55;
      this.scene.add(hill);
    });
    const lane = (answer: boolean) => {
      const material = this.toon(answer ? LANE_COLORS.true : LANE_COLORS.false);
      const road = this.mesh(new THREE.PlaneGeometry(ROAD_HALF, 140), material, false);
      road.rotation.x = -Math.PI / 2;
      road.position.set(answer ? -ROAD_HALF / 2 : ROAD_HALF / 2, 0.012, -55);
      this.scene.add(road);
      return material;
    };
    const lanes = { true: lane(true), false: lane(false) };
    const curb = this.toon('#ffffff');
    [-1, 1].forEach((side) => {
      const edge = this.mesh(new THREE.BoxGeometry(0.22, 0.12, 140), curb, false);
      edge.position.set(side * (ROAD_HALF + 0.11), 0.06, -55);
      this.scene.add(edge);
    });
    const dash = this.toon('#ffffff');
    for (let i = 0; i < 16; i++) {
      const d = this.mesh(new THREE.BoxGeometry(0.14, 0.03, 1.6), dash, false);
      d.position.set(0, 0.02, 0);
      this.scene.add(d);
      this.scrolling.push({ object: d, base: i * 4 });
    }
    return lanes;
  }

  private buildScenery() {
    const trunk = this.toon('#9a6a44');
    const leaves = ['#4fb83f', '#40c438', '#6acb4b', '#2f9e3a'].map((c) => this.toon(c));
    const flagColors = [BRAND.yellow, BRAND.sky, BRAND.coral, BRAND.green].map((c) =>
      this.toon(c, { side: THREE.DoubleSide }),
    );
    const pole = this.toon('#ffffff');
    const rng = mulberry(7);
    for (let i = 0; i < 22; i++) {
      const side = i % 2 ? 1 : -1;
      const tree = new THREE.Group();
      const height = 0.9 + rng() * 0.8;
      const t = this.mesh(new THREE.CylinderGeometry(0.12, 0.16, height, 7), trunk);
      t.position.y = height / 2;
      const round = rng() > 0.45;
      const crown = this.mesh(
        round
          ? new THREE.IcosahedronGeometry(0.75 + rng() * 0.35, 0)
          : new THREE.ConeGeometry(0.8, 1.9, 7),
        leaves[i % leaves.length],
      );
      crown.position.y = height + (round ? 0.55 : 0.85);
      tree.add(t, crown);
      tree.position.x = side * (5 + rng() * 7);
      tree.scale.setScalar(0.85 + rng() * 0.45);
      this.scene.add(tree);
      this.scrolling.push({ object: tree, base: i * (LOOP / 22) + rng() * 2 });
    }
    for (let i = 0; i < 8; i++) {
      [-1, 1].forEach((side) => {
        const flag = new THREE.Group();
        const p = this.mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.1, 6), pole);
        p.position.y = 1.05;
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.lineTo(-side * 0.75, -0.22);
        shape.lineTo(0, -0.44);
        const cloth = this.mesh(
          new THREE.ShapeGeometry(shape),
          flagColors[(i + (side > 0 ? 2 : 0)) % 4],
        );
        cloth.position.y = 2.05;
        flag.add(p, cloth);
        flag.position.x = side * (ROAD_HALF + 0.75);
        this.scene.add(flag);
        this.scrolling.push({ object: flag, base: i * 8 + (side > 0 ? 4 : 0) });
      });
    }
  }

  private buildGate(): Gate {
    const group = new THREE.Group();
    const navy = this.toon(BRAND.navy);
    const height = 3.1;
    [-1, 1].forEach((side) => {
      const post = this.mesh(new THREE.BoxGeometry(0.2, height, 0.2), navy);
      post.position.set(side * (ROAD_HALF + 0.05), height / 2, 0);
      group.add(post);
    });
    const beam = this.mesh(
      new THREE.BoxGeometry(ROAD_HALF * 2 + 0.6, 0.36, 0.32),
      this.toon(BRAND.yellow),
    );
    beam.position.y = height;
    group.add(beam);
    const badge = canvasTexture(128, 128, (c) => {
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(64, 64, 58, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 10;
      c.strokeStyle = BRAND.navy;
      c.stroke();
      c.fillStyle = BRAND.navy;
      c.font = `900 78px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('?', 64, 70);
    });
    this.textures.push(badge);
    const question = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 32),
      new THREE.MeshBasicMaterial({ map: badge.texture, transparent: true }),
    );
    question.position.set(0, height + 0.02, 0.17);
    group.add(question);
    const frames = {} as Gate['frames'];
    const panels = {} as Gate['panels'];
    ([true, false] as const).forEach((answer) => {
      const key = String(answer) as 'true' | 'false';
      const texture = canvasTexture(512, 480, panelPainter(answer));
      this.textures.push(texture);
      const sideMaterial = this.toon(answer ? BRAND.primary : BRAND.red);
      const face = this.toon('#ffffff', { map: texture.texture });
      const panel = this.mesh(new THREE.BoxGeometry(2.2, 2.05, 0.1), [
        sideMaterial,
        sideMaterial,
        sideMaterial,
        sideMaterial,
        face,
        sideMaterial,
      ]);
      panel.position.set(answer ? -1.17 : 1.17, 1.75, 0);
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(2.42, 2.27, 0.06),
        new THREE.MeshBasicMaterial({ color: BRAND.yellow }),
      );
      frame.position.set(panel.position.x, panel.position.y, -0.03);
      frame.visible = false;
      group.add(frame, panel);
      frames[key] = frame;
      panels[key] = panel;
    });
    this.scene.add(group);
    return { group, frames, panels };
  }

  private buildRunner(): Runner {
    const shirt = this.toon(this.state.color);
    const skin = this.toon('#f2b48c');
    const hair = this.toon('#3b2418');
    const pants = this.toon('#2b3a78');
    const shoe = this.toon('#ffffff');
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const legs = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.15, 0.86, 0);
      const leg = this.mesh(new THREE.CapsuleGeometry(0.1, 0.5, 4, 10), pants);
      leg.position.y = -0.36;
      const foot = this.mesh(new THREE.BoxGeometry(0.2, 0.13, 0.3), shoe);
      foot.position.set(0, -0.78, -0.04);
      pivot.add(leg, foot);
      body.add(pivot);
      return pivot;
    }) as [THREE.Group, THREE.Group];
    const torso = this.mesh(new THREE.CapsuleGeometry(0.27, 0.36, 6, 14), shirt);
    torso.position.y = 1.2;
    torso.scale.set(1.12, 1, 0.82);
    const hood = this.mesh(new THREE.SphereGeometry(0.2, 14, 10), shirt);
    hood.position.set(0, 1.52, 0.16);
    hood.scale.set(1.2, 0.8, 0.8);
    const neck = this.mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.14, 10), skin);
    neck.position.y = 1.56;
    const head = this.mesh(new THREE.SphereGeometry(0.27, 20, 16), skin);
    head.position.y = 1.82;
    // Vista di spalle: capelli che coprono la nuca, orecchie ai lati, nessun viso disegnato.
    const hairCap = this.mesh(new THREE.SphereGeometry(0.29, 20, 16), hair);
    hairCap.position.set(0, 1.86, 0.04);
    hairCap.scale.set(1, 0.98, 1);
    const ears = [-1, 1].map((side) => {
      const ear = this.mesh(new THREE.SphereGeometry(0.06, 8, 8), skin);
      ear.position.set(side * 0.3, 1.8, -0.02);
      return ear;
    });
    body.add(torso, hood, neck, head, hairCap, ...ears);
    const arms = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.36, 1.44, 0);
      const arm = this.mesh(new THREE.CapsuleGeometry(0.08, 0.38, 4, 10), shirt);
      arm.position.y = -0.27;
      const hand = this.mesh(new THREE.SphereGeometry(0.08, 10, 8), skin);
      hand.position.y = -0.54;
      pivot.add(arm, hand);
      pivot.rotation.z = side * 0.12;
      body.add(pivot);
      return pivot;
    }) as [THREE.Group, THREE.Group];
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.45, 24),
      new THREE.MeshBasicMaterial({
        color: '#1d4d1d',
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    root.add(shadow);
    this.scene.add(root);
    return { root, body, legs, arms, shirt };
  }

  private buildConfetti() {
    const count = 140;
    const mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.12, 0.2),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      count,
    );
    const palette = [BRAND.yellow, BRAND.sky, BRAND.coral, BRAND.green, '#ffffff'].map(
      (c) => new THREE.Color(c),
    );
    for (let i = 0; i < count; i++) {
      mesh.setColorAt(i, palette[i % palette.length]);
      this.particles.push({
        p: new THREE.Vector3(),
        v: new THREE.Vector3(),
        r: new THREE.Euler(),
        s: 0,
      });
    }
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  private burst(origin: THREE.Vector3) {
    const rng = Math.random;
    this.particles.forEach((particle) => {
      particle.p.copy(origin).add(new THREE.Vector3((rng() - 0.5) * 3, rng() * 0.8, rng() - 0.5));
      particle.v.set((rng() - 0.5) * 6, 3 + rng() * 5, 1 + rng() * 4);
      particle.r.set(rng() * 6, rng() * 6, rng() * 6);
      particle.s = 0.7 + rng() * 0.8;
    });
    this.confettiTime = 0;
    this.confetti.visible = true;
  }

  private passGate() {
    // La porta superata prosegue oltre la camera mentre ne arriva una nuova dall'orizzonte.
    this.ghost.group.position.z = this.gateZ;
    (['true', 'false'] as const).forEach((k) => {
      this.ghost.frames[k].visible = this.gate.frames[k].visible;
    });
    this.ghost.group.visible = true;
    this.ghostActive = true;
    this.burst(new THREE.Vector3(worldX(this.state.lane), 2, this.gateZ + 0.5));
  }

  private loop = () => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private update(dt: number) {
    const { lane, progress, running, outcome } = this.state;
    const moving = running && !outcome;
    if (moving) this.travel += SPEED * dt;
    this.scrolling.forEach(({ object, base }) => {
      object.position.z = loopZ(base, this.travel);
    });

    // Porta: avanza con il tempo del profilo; senza scelta si ferma al bivio.
    const targetZ = -(GATE_NEAR + (1 - progress) * (GATE_FAR - GATE_NEAR));
    this.gateZ = progress < 0.02 ? targetZ : damp(this.gateZ, targetZ, 12, dt);
    this.gate.group.position.z = this.gateZ;
    this.gate.frames.true.visible = lane === true;
    this.gate.frames.false.visible = lane === false;
    const shake =
      outcome === 'fail' && lane !== null
        ? Math.sin(this.fallTime * 40) * Math.max(0, 0.4 - this.fallTime) * 0.12
        : 0;
    this.gate.panels.true.position.x = -1.17 + (lane === true ? shake : 0);
    this.gate.panels.false.position.x = 1.17 + (lane === false ? shake : 0);
    if (this.ghostActive) {
      this.ghost.group.position.z += SPEED * 2.2 * dt;
      if (this.ghost.group.position.z > 8) {
        this.ghost.group.visible = false;
        this.ghostActive = false;
      }
    }

    // Corsie: quella scelta si illumina.
    this.lanes.true.color.set(lane === true ? LANE_COLORS.trueChosen : LANE_COLORS.true);
    this.lanes.false.color.set(lane === false ? LANE_COLORS.falseChosen : LANE_COLORS.false);

    this.animateRunner(dt, moving);

    if (this.confetti.visible) {
      this.confettiTime += dt;
      const matrix = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      this.particles.forEach((particle, i) => {
        particle.v.y -= 9 * dt;
        particle.v.multiplyScalar(1 - 0.8 * dt);
        particle.p.addScaledVector(particle.v, dt);
        particle.r.x += dt * 6;
        particle.r.y += dt * 4;
        q.setFromEuler(particle.r);
        scale.setScalar(particle.s * Math.max(0, 1 - this.confettiTime / 1.6));
        matrix.compose(particle.p, q, scale);
        this.confetti.setMatrixAt(i, matrix);
      });
      this.confetti.instanceMatrix.needsUpdate = true;
      if (this.confettiTime > 1.6) this.confetti.visible = false;
    }
  }

  private animateRunner(dt: number, moving: boolean) {
    const { root, body, legs, arms } = this.runner;
    const { lane, outcome } = this.state;
    const targetX = worldX(lane);
    const before = root.position.x;
    root.position.x = damp(root.position.x, targetX, 9, dt);
    const lateral = (root.position.x - before) / Math.max(dt, 0.001);
    body.rotation.z = damp(body.rotation.z, -lateral * 0.06, 10, dt);

    if (outcome === 'fail') {
      // Inciampo: il corridore si siede sulla pista, gambe avanti e mani dietro, senza drammi.
      this.fallTime += dt;
      body.rotation.x = damp(body.rotation.x, 0.22, 9, dt);
      body.position.y = damp(body.position.y, -0.6, 9, dt);
      legs[0].rotation.x = damp(legs[0].rotation.x, 1.45, 9, dt);
      legs[1].rotation.x = damp(legs[1].rotation.x, 1.25, 9, dt);
      arms[0].rotation.x = damp(arms[0].rotation.x, -0.6, 9, dt);
      arms[1].rotation.x = damp(arms[1].rotation.x, -0.6, 9, dt);
      return;
    }
    if (outcome === 'finish') {
      // Esultanza: saltelli con le braccia alzate.
      this.cheerTime += dt;
      body.rotation.x = damp(body.rotation.x, 0, 10, dt);
      body.position.y = Math.abs(Math.sin(this.cheerTime * 7)) * 0.35;
      arms[0].rotation.set(0, 0, damp(arms[0].rotation.z, -2.6, 10, dt));
      arms[1].rotation.set(0, 0, damp(arms[1].rotation.z, 2.6, 10, dt));
      legs.forEach((leg) => (leg.rotation.x = damp(leg.rotation.x, 0, 10, dt)));
      return;
    }
    arms[0].rotation.z = damp(arms[0].rotation.z, -0.12, 10, dt);
    arms[1].rotation.z = damp(arms[1].rotation.z, 0.12, 10, dt);
    if (moving) {
      this.phase += dt * 11;
      const s = Math.sin(this.phase);
      legs[0].rotation.x = s * 0.85;
      legs[1].rotation.x = -s * 0.85;
      arms[0].rotation.x = -s * 0.75;
      arms[1].rotation.x = s * 0.75;
      body.position.y = Math.abs(Math.cos(this.phase)) * 0.09;
      body.rotation.x = damp(body.rotation.x, -0.12, 8, dt);
    } else {
      // In attesa: respira e resta pronto, senza fretta.
      this.phase += dt * 2;
      legs.forEach((leg) => (leg.rotation.x = damp(leg.rotation.x, 0, 8, dt)));
      arms.forEach((arm) => (arm.rotation.x = damp(arm.rotation.x, 0, 8, dt)));
      body.position.y = Math.sin(this.phase) * 0.015;
      body.rotation.x = damp(body.rotation.x, 0, 8, dt);
    }
  }
}

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
