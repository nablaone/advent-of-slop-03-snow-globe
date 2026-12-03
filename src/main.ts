// A snow globe with the solar system inside. Grab it and shake it: the snow swirls,
// and the planets are knocked off their orbits. Every orbit drifts back to normal on its own.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createRocketEvent } from './rocket';
import './style.css';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

// ---------- constants ----------
const R = 2; // inner radius of the glass
const FLOOR_Y = -1.62; // snowy floor inside the globe
const SUN_R = 0.17;
const MAX_REACH = 1.86; // farthest a planet may swing from the sun
const SNOW_COUNT = 1600;

// ---------- renderer, scene, camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05060f);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 200);
const lookAt = new THREE.Vector3(0, -0.35, 0);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.75, 0.45, 1.05);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- helpers ----------
const randn = (): number => {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

const canvasTexture = (w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx === null) throw new Error('No 2D canvas');
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

const bandTexture = (colors: string[]): THREE.CanvasTexture =>
  canvasTexture(16, 256, (ctx) => {
    let y = 0;
    while (y < 256) {
      const h = 6 + Math.random() * 22;
      ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)] ?? '#fff';
      ctx.fillRect(0, y, 16, h);
      y += h;
    }
  });

const earthTexture = (): THREE.CanvasTexture =>
  canvasTexture(256, 128, (ctx) => {
    ctx.fillStyle = '#2a62c4';
    ctx.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = Math.random() < 0.7 ? '#3f8a3a' : '#b49a5c';
      ctx.beginPath();
      ctx.ellipse(Math.random() * 256, 20 + Math.random() * 88, 6 + Math.random() * 18, 4 + Math.random() * 10, Math.random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f2f6ff';
    ctx.fillRect(0, 0, 256, 9);
    ctx.fillRect(0, 119, 256, 9);
  });

const dotTexture = canvasTexture(64, 64, (ctx) => {
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
});

// ---------- distant stars ----------
{
  const n = 1800;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3(randn(), randn(), randn()).normalize().multiplyScalar(60 + Math.random() * 30);
    pos.set([v.x, v.y, v.z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9fb0d8, size: 0.25, map: dotTexture, transparent: true, depthWrite: false })));
}

// ---------- lights ----------
scene.add(new THREE.AmbientLight(0x6070a0, 0.35));
const keyLight = new THREE.DirectionalLight(0xdfe6ff, 1.2);
keyLight.position.set(3, 6, 5);
scene.add(keyLight);

// ---------- the globe (everything that moves when shaken) ----------
const globe = new THREE.Group();
scene.add(globe);

// base
{
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a2a17, roughness: 0.45, metalness: 0.1 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.6, 0.72, 64), wood);
  base.position.y = -2.0;
  globe.add(base);
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: 0.28 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.29, 0.045, 16, 96), gold);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -1.64;
  globe.add(ring);
  const foot = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.05, 16, 96), gold);
  foot.rotation.x = Math.PI / 2;
  foot.position.y = -2.36;
  globe.add(foot);

  const plaqueTex = canvasTexture(512, 112, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 112);
    g.addColorStop(0, '#e7c873');
    g.addColorStop(1, '#a9822f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 112);
    ctx.strokeStyle = '#6d5220';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 500, 100);
    ctx.fillStyle = '#3a2a0c';
    ctx.textAlign = 'center';
    ctx.font = '700 40px Georgia, serif';
    ctx.fillText('SOL', 256, 50);
    ctx.font = 'italic 24px Georgia, serif';
    ctx.fillText('4.6 billion years old · shake gently', 256, 88);
  });
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 0.23),
    new THREE.MeshStandardMaterial({ map: plaqueTex, metalness: 0.3, roughness: 0.5 }),
  );
  plaque.position.set(0, -2.0, 1.465);
  plaque.rotation.x = -0.42;
  globe.add(plaque);

  // snowy floor inside the glass
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(Math.sqrt(R * R - FLOOR_Y * FLOOR_Y), 64),
    new THREE.MeshStandardMaterial({ color: 0x6f7c99, roughness: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y - 0.01;
  globe.add(floor);
}

// the solar system, tilted toward the viewer
const system = new THREE.Group();
system.rotation.x = 0.42;
system.position.y = 0.05;
globe.add(system);

// sun
const sunMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.6, 0.55) });
const sun = new THREE.Mesh(new THREE.SphereGeometry(SUN_R, 48, 32), sunMat);
system.add(sun);
const corona = new THREE.Sprite(
  new THREE.SpriteMaterial({ map: dotTexture, color: new THREE.Color(1.0, 0.6, 0.25), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
);
corona.scale.setScalar(0.6);
system.add(corona);
const sunLight = new THREE.PointLight(0xfff0d8, 2.2, 0, 1.6);
system.add(sunLight);

// planets
type Planet = {
  name: string;
  mesh: THREE.Object3D;
  a0: number;
  e0: number;
  inc0: number;
  node0: number;
  peri0: number;
  omega: number; // mean angular speed at a0
  theta: number;
  // perturbations: da, de, dinc, dnode, dperi; each a damped spring
  x: Float32Array;
  v: Float32Array;
  k: number;
  c: number;
  heft: number; // heavier planets are harder to knock
  line: THREE.LineLoop;
  lineMat: THREE.LineBasicMaterial;
  lineBase: THREE.Color; // orbit colour when undisturbed
  a: number;
  e: number;
  dir: number; // 1 prograde, -1 retrograde
  precess: number; // how fast the ellipse itself turns, rad/s
  wobble: number; // how far the tilt nods, rad
  reach: number; // farthest from the sun
  spin: boolean;
};

const planetDefs: { name: string; a: number; r: number; period: number; e: number; map?: THREE.Texture; color?: number; ring?: boolean }[] = [
  { name: 'Mercury', a: 0.36, r: 0.032, period: 0.24, e: 0.2, color: 0x9c8f84 },
  { name: 'Venus', a: 0.5, r: 0.05, period: 0.62, e: 0.01, color: 0xe6c27a },
  { name: 'Earth', a: 0.65, r: 0.055, period: 1, e: 0.02, map: earthTexture() },
  { name: 'Mars', a: 0.8, r: 0.042, period: 1.88, e: 0.09, color: 0xc1502e },
  { name: 'Jupiter', a: 1.06, r: 0.12, period: 11.86, e: 0.05, map: bandTexture(['#d8b27f', '#b98457', '#efe0c4', '#a5674a', '#e2c79c']) },
  { name: 'Saturn', a: 1.33, r: 0.1, period: 29.4, e: 0.05, map: bandTexture(['#e8d6a4', '#d1b77a', '#f2e6c4', '#c4a56a']), ring: true },
  { name: 'Uranus', a: 1.55, r: 0.07, period: 84, e: 0.04, color: 0x96d9e6 },
  { name: 'Neptune', a: 1.74, r: 0.068, period: 164, e: 0.01, color: 0x4466dd },
];

const ORBIT_SEGMENTS = 160;
const planets: Planet[] = planetDefs.map((d, i) => {
  const mat = new THREE.MeshStandardMaterial({ color: d.color ?? 0xffffff, map: d.map ?? null, roughness: 0.75, metalness: 0 });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(d.r, 32, 20), mat);
  mesh.rotation.z = 0.3;
  if (d.ring === true) {
    const ringTex = canvasTexture(256, 4, (ctx) => {
      for (let x = 0; x < 256; x++) {
        const a = 0.25 + 0.6 * Math.abs(Math.sin(x * 0.13) * Math.sin(x * 0.041));
        ctx.fillStyle = `rgba(226,205,150,${x < 90 && x > 80 ? 0.05 : a})`;
        ctx.fillRect(x, 0, 1, 4);
      }
    });
    const ringGeo = new THREE.RingGeometry(d.r * 1.35, d.r * 2.3, 64, 1);
    // map the texture radially
    const uv = ringGeo.attributes.uv as THREE.BufferAttribute;
    const p = ringGeo.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j < p.count; j++) {
      const rr = Math.hypot(p.getX(j), p.getY(j));
      uv.setXY(j, (rr - d.r * 1.35) / (d.r * 0.95), 0.5);
    }
    const ringMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshStandardMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.8 }),
    );
    ringMesh.rotation.x = Math.PI / 2 - 0.45;
    mesh.add(ringMesh);
  }
  system.add(mesh);

  const lineMat = new THREE.LineBasicMaterial({ color: 0x8fa8ff, transparent: true, opacity: 0.2, depthWrite: false });
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ORBIT_SEGMENTS * 3), 3));
  const line = new THREE.LineLoop(lineGeo, lineMat);
  system.add(line);

  const k = 0.7 + (7 - i) * 0.12; // inner planets spring back faster
  return {
    name: d.name,
    mesh,
    a0: d.a,
    e0: d.e,
    inc0: (Math.random() - 0.5) * 0.06,
    node0: Math.random() * Math.PI * 2,
    peri0: Math.random() * Math.PI * 2,
    omega: (Math.PI * 2) / (9 * Math.sqrt(d.period)),
    theta: Math.random() * Math.PI * 2,
    x: new Float32Array(5),
    v: new Float32Array(5),
    k,
    c: 2 * 0.38 * Math.sqrt(k), // underdamped: the orbit wobbles a little, then settles
    heft: 1 / (1 + d.r * 6),
    line,
    lineMat,
    lineBase: new THREE.Color(0x8fa8ff),
    a: d.a,
    e: d.e,
    dir: 1,
    precess: 0,
    wobble: 0,
    reach: MAX_REACH,
    spin: true,
  };
});

// ---------- Santa ----------
// A sled with three reindeer on an orbit no planet would choose: backwards, steeply tilted, very stretched,
// and the whole ellipse keeps turning and nodding. Built facing +z, so lookAt points it along the path.
const santa = new THREE.Group();
const santaParts = (() => {
  const red = new THREE.MeshStandardMaterial({ color: 0xc4161c, roughness: 0.45 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.9 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8b04a, metalness: 1, roughness: 0.3 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf1c7a5, roughness: 0.8 });
  const brown = new THREE.MeshStandardMaterial({ color: 0x7a4b2a, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3b2414, roughness: 0.9 });
  const sackMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 1 });
  const box = (w: number, h: number, l: number, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
    mesh.position.set(x, y, z);
    return mesh;
  };
  const ball = (r: number, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m);
    mesh.position.set(x, y, z);
    return mesh;
  };

  const sled = new THREE.Group();
  sled.add(box(0.07, 0.03, 0.1, red, 0, 0, 0)); // seat tub
  sled.add(box(0.07, 0.045, 0.015, red, 0, 0.02, -0.045)); // backrest
  sled.add(box(0.074, 0.006, 0.104, gold, 0, 0.016, 0)); // gold trim
  for (const x of [-0.03, 0.03]) {
    sled.add(box(0.006, 0.006, 0.13, gold, x, -0.03, 0.005)); // runner
    const curl = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.003, 6, 12, Math.PI), gold);
    curl.rotation.y = Math.PI / 2;
    curl.position.set(x, -0.016, 0.07);
    sled.add(curl);
    sled.add(box(0.004, 0.022, 0.004, gold, x, -0.02, -0.03)); // strut
  }
  // Santa
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.04, 16), red);
  body.position.set(0, 0.035, -0.012);
  sled.add(body);
  sled.add(box(0.05, 0.006, 0.05, white, 0, 0.017, -0.012)); // fur trim
  sled.add(ball(0.014, skin, 0, 0.068, -0.01)); // head
  sled.add(ball(0.012, white, 0, 0.061, 0.0)); // beard
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.03, 16), red);
  hat.position.set(0, 0.09, -0.012);
  hat.rotation.x = -0.35;
  sled.add(hat);
  sled.add(ball(0.006, white, 0, 0.104, -0.018)); // pom-pom
  sled.add(ball(0.022, sackMat, 0, 0.03, -0.042)); // sack of presents
  santa.add(sled);

  // reindeer, two in a row and Rudolph in front
  const deer: THREE.Group[] = [];
  const positions: [number, number][] = [
    [-0.022, 0.13],
    [0.022, 0.13],
    [0, 0.2],
  ];
  positions.forEach(([x, z], i) => {
    const d = new THREE.Group();
    d.add(box(0.016, 0.018, 0.045, brown, 0, 0, 0)); // body
    d.add(box(0.01, 0.022, 0.01, brown, 0, 0.014, 0.022)); // neck
    d.add(box(0.012, 0.011, 0.018, brown, 0, 0.026, 0.03)); // head
    for (const sx of [-1, 1]) {
      const antler = box(0.002, 0.018, 0.002, dark, sx * 0.005, 0.04, 0.024);
      antler.rotation.z = sx * 0.5;
      d.add(antler);
      d.add(box(0.003, 0.02, 0.003, dark, sx * 0.005, -0.017, 0.016)); // front legs
      d.add(box(0.003, 0.02, 0.003, dark, sx * 0.005, -0.017, -0.016)); // back legs
    }
    if (i === 2) {
      // Rudolph's nose: bright enough to glow through the bloom
      d.add(ball(0.0045, new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.4, 0.3) }), 0, 0.026, 0.041));
    }
    d.position.set(x, 0.005, z);
    santa.add(d);
    deer.push(d);
  });
  // reins
  const reinGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.02, 0.03, 0.04), new THREE.Vector3(-0.022, 0.015, 0.11),
    new THREE.Vector3(0.02, 0.03, 0.04), new THREE.Vector3(0.022, 0.015, 0.11),
    new THREE.Vector3(-0.022, 0.015, 0.15), new THREE.Vector3(0, 0.015, 0.18),
    new THREE.Vector3(0.022, 0.015, 0.15), new THREE.Vector3(0, 0.015, 0.18),
  ]);
  santa.add(new THREE.LineSegments(reinGeo, new THREE.LineBasicMaterial({ color: 0xd8b04a })));
  santa.scale.setScalar(1.9);
  return { deer, sled };
})();
system.add(santa);

{
  const lineMat = new THREE.LineDashedMaterial({ color: 0xffd36a, transparent: true, opacity: 0.5, depthWrite: false, dashSize: 0.04, gapSize: 0.03 });
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ORBIT_SEGMENTS * 3), 3));
  const line = new THREE.LineLoop(lineGeo, lineMat);
  system.add(line);
  const k = 0.9;
  planets.push({
    name: 'Santa',
    mesh: santa,
    a0: 0.92,
    e0: 0.58,
    inc0: 1.15, // about 65 degrees off the plane of the planets
    node0: 0.4,
    peri0: 1.2,
    omega: (Math.PI * 2) / 15,
    theta: 2.5,
    x: new Float32Array(5),
    v: new Float32Array(5),
    k,
    c: 2 * 0.38 * Math.sqrt(k),
    heft: 1.3, // light sled: shaking throws it further than any planet
    line,
    lineMat: lineMat as unknown as THREE.LineBasicMaterial,
    lineBase: new THREE.Color(0xffd36a),
    a: 0.92,
    e: 0.58,
    dir: -1,
    precess: 0.11,
    wobble: 0.35,
    reach: 1.5, // stays clear of the snowy floor whichever way the ellipse turns
    spin: false,
  });
}

// sparkle trail behind the sled
const TRAIL = 90;
const trailPos = new Float32Array(TRAIL * 3);
const trailCol = new Float32Array(TRAIL * 3);
const trailGeo = new THREE.BufferGeometry();
trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
const trail = new THREE.Points(
  trailGeo,
  new THREE.PointsMaterial({ size: 0.05, map: dotTexture, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
);
trail.frustumCulled = false;
system.add(trail);
let trailHead = 0;
let trailTimer = 0;

// the Moon
const moon = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), new THREE.MeshStandardMaterial({ color: 0xcfcfcf, roughness: 0.9 }));
system.add(moon);
let moonAngle = 0;

// asteroid belt
const belt = (() => {
  const n = 500;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = 0.88 + Math.random() * 0.1;
    const t = Math.random() * Math.PI * 2;
    pos.set([Math.cos(t) * r, (Math.random() - 0.5) * 0.03, Math.sin(t) * r], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9a8a78, size: 0.012, map: dotTexture, transparent: true, depthWrite: false }));
  system.add(pts);
  return pts;
})();

// orbit geometry: point on a tilted ellipse, in the system's frame
const orbitPoint = (a: number, e: number, inc: number, node: number, peri: number, theta: number, out: THREE.Vector3): THREE.Vector3 => {
  const r = (a * (1 - e * e)) / (1 + e * Math.cos(theta));
  const px = r * Math.cos(theta + peri);
  const pz = r * Math.sin(theta + peri);
  const y = -pz * Math.sin(inc);
  const z1 = pz * Math.cos(inc);
  return out.set(px * Math.cos(node) + z1 * Math.sin(node), y, -px * Math.sin(node) + z1 * Math.cos(node));
};

// ---------- snow ----------
const snowPos = new Float32Array(SNOW_COUNT * 3);
const snowVel = new Float32Array(SNOW_COUNT * 3);
const snowSeed = new Float32Array(SNOW_COUNT);
for (let i = 0; i < SNOW_COUNT; i++) {
  let p: THREE.Vector3;
  do p = new THREE.Vector3((Math.random() * 2 - 1) * R, (Math.random() * 2 - 1) * R, (Math.random() * 2 - 1) * R);
  while (p.length() > R - 0.05 || p.y < FLOOR_Y);
  // a third starts already settled on the floor
  if (i < SNOW_COUNT / 3) p.y = FLOOR_Y + Math.random() * 0.02;
  snowPos.set([p.x, p.y, p.z], i * 3);
  snowSeed[i] = Math.random();
}
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snow = new THREE.Points(
  snowGeo,
  new THREE.PointsMaterial({ color: 0xf4f8ff, size: 0.04, map: dotTexture, transparent: true, depthWrite: false, opacity: 0.95 }),
);
snow.frustumCulled = false;
globe.add(snow);

// ---------- the glass ----------
const glass = new THREE.Mesh(
  new THREE.SphereGeometry(R + 0.02, 96, 64),
  new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    roughness: 0.04,
    transparent: true,
    opacity: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.4,
    depthWrite: false,
  }),
);
glass.renderOrder = 10;
globe.add(glass);
const rim = new THREE.Mesh(
  new THREE.SphereGeometry(R + 0.025, 96, 64),
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(0.45, 0.6, 1.0) } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; varying vec3 vN; varying vec3 vV;
      void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 3.0); gl_FragColor = vec4(uColor * f * 0.9, f); }`,
  }),
);
rim.renderOrder = 11;
globe.add(rim);

// ---------- Earth's answer to too much shaking ----------
const earthMesh = planets[2]?.mesh;
if (earthMesh === undefined) throw new Error('Missing Earth');
const rocketEvent = createRocketEvent({ globe, camera, earth: earthMesh, radius: R, dot: dotTexture });
const SHAKE_LIMIT = 3; // seconds of shaking Earth puts up with
let shakeTime = 0;
let calmTime = 0;

// ---------- shaking: input ----------
const globePos = new THREE.Vector3();
const globeVel = new THREE.Vector3();
const globeAcc = new THREE.Vector3();
const target = new THREE.Vector3();
let dragging = false;
let dragStart = { x: 0, y: 0 };
let autoShakeUntil = 0;
let shakeEnergy = 0; // smoothed, 0..~1
let snowStir = 0; // how stirred up the snow is, 0..1; even a small shake fills it, it fades over seconds
const deviceKick = new THREE.Vector3();

const worldPerPixel = (): number => (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(lookAt)) / window.innerHeight;

renderer.domElement.addEventListener('pointerdown', (ev) => {
  dragging = true;
  dragStart = { x: ev.clientX, y: ev.clientY };
  renderer.domElement.setPointerCapture(ev.pointerId);
  document.body.classList.add('grabbing');
  askMotionPermission();
});
renderer.domElement.addEventListener('pointermove', (ev) => {
  if (!dragging) return;
  const k = worldPerPixel();
  target.set((ev.clientX - dragStart.x) * k, -(ev.clientY - dragStart.y) * k, 0);
  if (target.length() > 1.1) target.setLength(1.1);
});
const release = (): void => {
  dragging = false;
  target.set(0, 0, 0);
  document.body.classList.remove('grabbing');
};
renderer.domElement.addEventListener('pointerup', release);
renderer.domElement.addEventListener('pointercancel', release);

const shakeButton = document.createElement('button');
shakeButton.type = 'button';
shakeButton.textContent = 'Shake it';
shakeButton.addEventListener('click', () => {
  autoShakeUntil = performance.now() + 1100;
  askMotionPermission();
});
window.addEventListener('keydown', (ev) => {
  if (ev.code === 'Space') {
    ev.preventDefault();
    autoShakeUntil = performance.now() + 1100;
  }
});

// phones: shake the phone itself
let motionAsked = false;
function askMotionPermission(): void {
  if (motionAsked) return;
  motionAsked = true;
  const DME = window.DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
  if (DME?.requestPermission !== undefined) void DME.requestPermission().catch(() => undefined);
}
window.addEventListener('devicemotion', (ev) => {
  const a = ev.acceleration;
  if (a === null) return;
  const ax = a.x ?? 0;
  const ay = a.y ?? 0;
  if (Math.hypot(ax, ay) > 2.5) deviceKick.x += ax * 0.012, deviceKick.y += ay * 0.012;
});

// ---------- HUD ----------
const hud = document.createElement('div');
hud.className = 'hud';
hud.innerHTML = `
  <h1>Snow globe <span>· the solar system</span></h1>
  <p class="hint">Grab the globe and shake it. Orbits find their way home.</p>
  <div class="meter"><div class="bar"></div></div>
  <p class="status"></p>`;
hud.appendChild(shakeButton);
document.body.appendChild(hud);
const bar = hud.querySelector<HTMLElement>('.bar');
const status = hud.querySelector<HTMLElement>('.status');

// ---------- simulation ----------
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const localAcc = new THREE.Vector3();
const invQuat = new THREE.Quaternion();
const sunLocal = new THREE.Vector3();
let time = 0;

const updateGlobe = (dt: number, now: number): void => {
  if (now < autoShakeUntil) {
    const t = (autoShakeUntil - now) / 1100;
    target.set(Math.sin(now * 0.028) * 0.75 * t, Math.sin(now * 0.021 + 1) * 0.45 * t, 0);
  } else if (!dragging && autoShakeUntil !== 0) {
    target.set(0, 0, 0);
    autoShakeUntil = 0;
  }
  globeVel.add(deviceKick);
  deviceKick.multiplyScalar(0);
  // stiff spring toward the pointer: the globe is heavy, so it lags and overshoots a little
  globeAcc.copy(target).sub(globePos).multiplyScalar(140).addScaledVector(globeVel, -13);
  globeVel.addScaledVector(globeAcc, dt);
  globePos.addScaledVector(globeVel, dt);
  globe.position.copy(globePos);
  globe.rotation.z = THREE.MathUtils.clamp(-globeVel.x * 0.07, -0.35, 0.35);
  globe.rotation.x = THREE.MathUtils.clamp(-globeVel.y * 0.05, -0.3, 0.3);

  const a = globeAcc.length();
  shakeEnergy = Math.max(shakeEnergy * Math.exp(-dt * 1.6), Math.min(1.2, Math.max(0, a - 6) / 90));
  // how long the shaking has gone on; short pauses do not count as stopping
  if (a > 12) {
    shakeTime += dt;
    calmTime = 0;
  } else {
    calmTime += dt;
    if (calmTime > 0.4) shakeTime = 0;
    else if (shakeTime > 0) shakeTime += dt;
  }
  if (shakeTime > SHAKE_LIMIT && !rocketEvent.busy()) {
    rocketEvent.trigger();
    shakeTime = 0;
  }
  snowStir = Math.min(1, snowStir * Math.exp(-dt * 0.45) + Math.max(0, a - 2) * dt * 0.08);
};

const updatePlanets = (dt: number): void => {
  const accMag = globeAcc.length();
  const kick = Math.max(0, accMag - 8) * dt; // the hit this frame
  for (const p of planets) {
    if (kick > 0) {
      const s = kick * 0.022 * p.heft;
      p.v[0] = (p.v[0] ?? 0) + randn() * s * 1.6; // semi-major axis
      p.v[1] = (p.v[1] ?? 0) + randn() * s * 0.9; // eccentricity
      p.v[2] = (p.v[2] ?? 0) + randn() * s * 1.6; // inclination
      p.v[3] = (p.v[3] ?? 0) + randn() * s * 2.0; // node
      p.v[4] = (p.v[4] ?? 0) + randn() * s * 2.0; // perihelion
    }
    for (let j = 0; j < 5; j++) {
      const x = p.x[j] ?? 0;
      let v = p.v[j] ?? 0;
      v += (-p.k * x - p.c * v) * dt;
      p.v[j] = v;
      p.x[j] = x + v * dt;
    }
    let e = Math.min(0.72, Math.abs(p.e0 + (p.x[1] ?? 0)));
    let a = Math.max(0.24, p.a0 + (p.x[0] ?? 0));
    if (a * (1 + e) > p.reach) a = p.reach / (1 + e);
    if (a * (1 - e) < SUN_R + 0.08) e = 1 - (SUN_R + 0.08) / a;
    p.a = a;
    p.e = e;
    p.node0 += p.precess * dt;
    p.peri0 -= p.precess * 0.6 * dt;
    const inc = p.inc0 + Math.sin(time * 0.37) * p.wobble + (p.x[2] ?? 0);
    const node = p.node0 + (p.x[3] ?? 0);
    const peri = p.peri0 + (p.x[4] ?? 0);

    // Kepler: faster near the sun, slower far away
    const dth = p.omega * Math.pow(p.a0 / a, 1.5) * Math.pow(1 + e * Math.cos(p.theta), 2) / Math.pow(1 - e * e, 1.5);
    p.theta += p.dir * dth * dt;
    orbitPoint(a, e, inc, node, peri, p.theta, p.mesh.position);
    if (p.spin) p.mesh.rotation.y += dt * 1.5;
    else {
      // face along the path
      orbitPoint(a, e, inc, node, peri, p.theta + p.dir * 0.02, tmp);
      p.mesh.lookAt(system.localToWorld(tmp));
    }

    const geo = p.line.geometry.attributes.position as THREE.BufferAttribute;
    for (let s = 0; s < ORBIT_SEGMENTS; s++) {
      orbitPoint(a, e, inc, node, peri, (s / ORBIT_SEGMENTS) * Math.PI * 2, tmp);
      geo.setXYZ(s, tmp.x, tmp.y, tmp.z);
    }
    geo.needsUpdate = true;
    if (!p.spin) p.line.computeLineDistances();
    const dev = Math.min(1, deviation(p));
    p.lineMat.opacity = (p.spin ? 0.16 : 0.45) + dev * 0.5;
    p.lineMat.color.copy(p.lineBase).lerp(disturbed, dev);
  }
  const earth = planets[2];
  if (earth !== undefined) {
    moonAngle += dt * 3.2;
    moon.position.copy(earth.mesh.position).add(tmp.set(Math.cos(moonAngle) * 0.1, Math.sin(moonAngle) * 0.02, Math.sin(moonAngle) * 0.1));
  }
  belt.rotation.y += dt * 0.05;
};

const disturbed = new THREE.Color(1, 0.36, 0.4);

const updateSanta = (dt: number): void => {
  // reindeer gallop
  santaParts.deer.forEach((d, i) => {
    d.position.y = 0.005 + Math.abs(Math.sin(time * 9 + i * 1.3)) * 0.008;
    d.rotation.x = Math.sin(time * 9 + i * 1.3) * 0.12;
  });
  santaParts.sled.rotation.z = Math.sin(time * 2.3) * 0.08;
  // drop a sparkle behind the sled
  trailTimer += dt;
  while (trailTimer > 0.03) {
    trailTimer -= 0.03;
    const o = trailHead * 3;
    tmp.set((Math.random() - 0.5) * 0.03, -0.02 + (Math.random() - 0.5) * 0.02, -0.06).applyMatrix4(santa.matrix);
    trailPos[o] = tmp.x;
    trailPos[o + 1] = tmp.y;
    trailPos[o + 2] = tmp.z;
    trailHead = (trailHead + 1) % TRAIL;
  }
  for (let i = 0; i < TRAIL; i++) {
    const age = (trailHead - 1 - i + TRAIL) % TRAIL; // 0: newest
    const f = (1 - age / TRAIL) ** 2 * (0.6 + 0.4 * Math.sin(time * 20 + i));
    trailCol[i * 3] = 1.6 * f;
    trailCol[i * 3 + 1] = 1.2 * f;
    trailCol[i * 3 + 2] = 0.5 * f;
  }
  (trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  (trailGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
};

const deviation = (p: Planet): number =>
  Math.abs(p.x[0] ?? 0) / 0.25 + Math.abs(p.x[1] ?? 0) / 0.15 + Math.abs(p.x[2] ?? 0) / 0.3 + Math.abs(p.x[3] ?? 0) / 0.8 + Math.abs(p.x[4] ?? 0) / 0.8;

const updateSnow = (dt: number): void => {
  // gravity and the globe's own motion, as felt inside the glass
  invQuat.copy(globe.quaternion).invert();
  localAcc.copy(globeAcc).multiplyScalar(-0.1).add(tmp2.set(0, -0.24, 0)).applyQuaternion(invQuat);
  sunLocal.set(0, 0, 0).applyMatrix4(system.matrix);
  const turb = snowStir * 3.2;
  const drag = Math.exp(-dt * 2.0);
  const wall = R - 0.035;
  for (let i = 0; i < SNOW_COUNT; i++) {
    const o = i * 3;
    let px = snowPos[o] ?? 0;
    let py = snowPos[o + 1] ?? 0;
    let pz = snowPos[o + 2] ?? 0;
    let vx = snowVel[o] ?? 0;
    let vy = snowVel[o + 1] ?? 0;
    let vz = snowVel[o + 2] ?? 0;
    const sd = snowSeed[i] ?? 0;

    let ax = localAcc.x * (0.7 + sd * 0.6);
    let ay = localAcc.y * (0.7 + sd * 0.6);
    let az = localAcc.z * (0.7 + sd * 0.6);
    // swirl while the globe is being shaken
    if (turb > 0.01) {
      ax += Math.sin(py * 2.3 + time * 3.1 + sd * 6) * turb * 1.6;
      ay += Math.sin(pz * 2.1 + time * 2.7 + sd * 4) * turb * 1.6 + turb * 0.2;
      az += Math.sin(px * 2.5 + time * 3.3 + sd * 5) * turb * 1.6;
    }
    // flutter
    ax += Math.sin(time * 1.3 + sd * 40) * 0.05;
    az += Math.cos(time * 1.1 + sd * 30) * 0.05;
    // snow does not pass through the sun
    const dx = px - sunLocal.x;
    const dy = py - sunLocal.y;
    const dz = pz - sunLocal.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-4;
    if (d < SUN_R + 0.03) {
      const s = (SUN_R + 0.03) / d;
      px = sunLocal.x + dx * s;
      py = sunLocal.y + dy * s;
      pz = sunLocal.z + dz * s;
    }
    vx = (vx + ax * dt) * drag;
    vy = (vy + ay * dt) * drag;
    vz = (vz + az * dt) * drag;
    px += vx * dt;
    py += vy * dt;
    pz += vz * dt;

    if (py < FLOOR_Y) {
      py = FLOOR_Y;
      if (vy < 0) vy = 0;
      vx *= 0.8;
      vz *= 0.8;
    }
    // a shake kicks settled snow back up into the water
    if (py < FLOOR_Y + 0.05 && snowStir > 0.04 && Math.random() < snowStir * 0.25) {
      vy = (1 + Math.random() * 4.5) * snowStir;
      vx += (Math.random() - 0.5) * snowStir * 3.5;
      vz += (Math.random() - 0.5) * snowStir * 3.5;
    }
    const len = Math.sqrt(px * px + py * py + pz * pz);
    if (len > wall) {
      const nx = px / len;
      const ny = py / len;
      const nz = pz / len;
      px = nx * wall;
      py = ny * wall;
      pz = nz * wall;
      const vn = vx * nx + vy * ny + vz * nz;
      if (vn > 0) {
        vx -= vn * nx;
        vy -= vn * ny;
        vz -= vn * nz;
      }
      vx *= 0.9;
      vy *= 0.9;
      vz *= 0.9;
    }
    snowPos[o] = px;
    snowPos[o + 1] = py;
    snowPos[o + 2] = pz;
    snowVel[o] = vx;
    snowVel[o + 1] = vy;
    snowVel[o + 2] = vz;
  }
  (snowGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
};

const updateHud = (): void => {
  let sum = 0;
  for (const p of planets) sum += Math.min(1, deviation(p));
  const chaos = sum / planets.length;
  if (bar !== null) {
    bar.style.width = `${(chaos * 100).toFixed(1)}%`;
    bar.style.background = chaos > 0.5 ? '#ff6a55' : chaos > 0.12 ? '#ffc35a' : '#7fd0ff';
  }
  if (status !== null) {
    const worst = planets.reduce((m, p) => (deviation(p) > deviation(m) ? p : m));
    status.textContent =
      rocketEvent.status() ??
      (chaos < 0.03
        ? 'All orbits nominal.'
        : chaos < 0.12
          ? 'Orbits settling back…'
          : `Orbits disturbed: ${Math.round(chaos * 100)}%. ${worst.name} is furthest off course.`);
  }
};

// ---------- camera, resize, loop ----------
const placeCamera = (): void => {
  const aspect = window.innerWidth / window.innerHeight;
  const dist = aspect < 0.8 ? 11.5 / Math.max(aspect, 0.45) * 0.62 : 9.2;
  camera.position.set(Math.sin(time * 0.05) * 1.2, 1.9, dist);
  camera.lookAt(lookAt);
};

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

let last = performance.now();
let hudTimer = 0;
const frame = (now: number): void => {
  const dt = Math.max(0, Math.min(0.033, (now - last) / 1000));
  last = now;
  time += dt;
  placeCamera();
  updateGlobe(dt, now);
  globe.updateMatrixWorld();
  updatePlanets(dt);
  rocketEvent.update(dt, time);
  santa.updateMatrix();
  updateSanta(dt);
  updateSnow(dt);
  sun.rotation.y += dt * 0.3;
  const pulse = 1 + Math.sin(time * 2.1) * 0.04 + shakeEnergy * 0.5;
  corona.scale.setScalar(0.6 * pulse);
  sunLight.intensity = 2.2 * (1 + shakeEnergy * 0.4);
  hudTimer += dt;
  if (hudTimer > 0.1) {
    hudTimer = 0;
    updateHud();
  }
  composer.render();
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

// for testing from the console
Object.assign(window, { __globe: { planets, shake: () => (autoShakeUntil = performance.now() + 1100) } });
