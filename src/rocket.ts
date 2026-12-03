// Shake the globe for too long and Earth answers: a rocket launches from Earth, circles the sun three times,
// lands on the snowy floor, and an astronaut walks out and puts up a banner. Then everyone goes home.
import * as THREE from 'three';

type Options = {
  globe: THREE.Object3D; // everything here lives in the globe's frame, so it moves with the glass
  camera: THREE.Camera;
  earth: THREE.Object3D;
  sun: THREE.Object3D;
  floorY: number; // the snowy floor inside the globe
  dot: THREE.Texture;
};

export type RocketEvent = {
  trigger: () => void;
  busy: () => boolean;
  update: (dt: number, time: number) => void;
};

const BANNER_TEXT = ['Stop shaking.', 'We got Christmas on Earth'];

// timeline, seconds since the launch
const T_LOOPS = 10.5; // three laps around the sun, spiralling outward
const T_LAND = 13; // down to the floor, tail first
const T_HATCH = 13.6;
const T_ARRIVE = 15;
const T_UNFURLED = 16;
const T_ROLL = 28;
const T_ROLLED = 29;
const T_BOARDED = 30.4;
const T_HOME = 34;

const LOOPS = 3;
const ROCKET_SCALE = 1.6;
const ASTRO_SCALE = 2.0;

const smooth = (a: number, b: number, t: number): number => {
  const x = THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};

const bezier = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, t: number, out: THREE.Vector3): THREE.Vector3 => {
  const u = 1 - t;
  return out
    .copy(p0)
    .multiplyScalar(u * u * u)
    .addScaledVector(p1, 3 * u * u * t)
    .addScaledVector(p2, 3 * u * t * t)
    .addScaledVector(p3, t * t * t);
};

export const createRocketEvent = ({ globe, camera, earth, sun, floorY, dot }: Options): RocketEvent => {
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4, metalness: 0.2 });
  const red = new THREE.MeshStandardMaterial({ color: 0xd0202a, roughness: 0.5 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x333840, roughness: 0.4, metalness: 0.8 });
  const glassBlue = new THREE.MeshStandardMaterial({ color: 0x66b6ff, roughness: 0.1, metalness: 0.3, emissive: 0x113355 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe0a83a, roughness: 0.15, metalness: 1 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.7 });

  // ---------- rocket: nose along +y, base at y = -0.11 ----------
  const rocket = new THREE.Group();
  {
    rocket.add(new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.18, 20), white));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.08, 20), red);
    nose.position.y = 0.13;
    rocket.add(nose);
    const porthole = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 8), glassBlue);
    porthole.position.set(0, 0.04, 0.03);
    porthole.scale.z = 0.5;
    rocket.add(porthole);
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.05, 0.03), red);
      const a = (i / 3) * Math.PI * 2;
      fin.position.set(Math.sin(a) * 0.045, -0.075, Math.cos(a) * 0.045);
      fin.rotation.y = a;
      rocket.add(fin);
    }
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.025, 16), darkMetal);
    nozzle.position.y = -0.1;
    rocket.add(nozzle);
  }
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.022, 0.1, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.5, 0.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  flame.rotation.x = Math.PI; // points down
  flame.position.y = -0.16;
  rocket.add(flame);
  rocket.scale.setScalar(ROCKET_SCALE);
  rocket.visible = false;
  globe.add(rocket);
  const ROCKET_HALF = 0.11 * ROCKET_SCALE;

  // exhaust
  const EXHAUST = 160;
  const exPos = new Float32Array(EXHAUST * 3);
  const exVel = new Float32Array(EXHAUST * 3);
  const exCol = new Float32Array(EXHAUST * 3);
  const exAge = new Float32Array(EXHAUST).fill(9);
  const exGeo = new THREE.BufferGeometry();
  exGeo.setAttribute('position', new THREE.BufferAttribute(exPos, 3));
  exGeo.setAttribute('color', new THREE.BufferAttribute(exCol, 3));
  const exhaust = new THREE.Points(
    exGeo,
    new THREE.PointsMaterial({ size: 0.05, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  exhaust.frustumCulled = false;
  globe.add(exhaust);
  let exCursor = 0;
  let exDebt = 0;

  // ---------- astronaut: feet at the origin, up is +y, faces +z ----------
  const astronaut = new THREE.Group();
  const astroBody = new THREE.Group();
  astronaut.add(astroBody);
  const legs: THREE.Mesh[] = [];
  {
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.03, 6, 12), white);
    torso.position.y = 0.06;
    astroBody.add(torso);
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.04, 0.018), white);
    pack.position.set(0, 0.065, -0.022);
    astroBody.add(pack);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.021, 16, 12), white);
    helmet.position.y = 0.105;
    astroBody.add(helmet);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), gold);
    visor.position.set(0, 0.106, 0.009);
    visor.scale.z = 0.7;
    astroBody.add(visor);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.04, 0.014), white);
      leg.geometry.translate(0, -0.02, 0); // pivot at the hip
      leg.position.set(sx * 0.009, 0.04, 0);
      astroBody.add(leg);
      legs.push(leg);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.036, 0.011), white);
      arm.position.set(sx * 0.027, 0.07, 0.006);
      arm.rotation.z = sx * 0.35;
      arm.rotation.x = -0.5;
      astroBody.add(arm);
    }
  }
  astronaut.scale.setScalar(ASTRO_SCALE);
  astronaut.visible = false;
  globe.add(astronaut);

  // ---------- banner on two poles ----------
  const BANNER_W = 1.7;
  const BANNER_H = 0.45;
  const BANNER_TOP = floorY + 0.85; // height of the banner's top edge
  const bannerTex = (() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 270;
    const ctx = c.getContext('2d');
    if (ctx === null) throw new Error('No 2D canvas');
    ctx.fillStyle = '#fbf6ea';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#c4161c';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, c.width - 18, c.height - 18);
    ctx.setLineDash([22, 18]);
    ctx.strokeStyle = '#1f7a3a';
    ctx.lineWidth = 5;
    ctx.strokeRect(30, 30, c.width - 60, c.height - 60);
    ctx.fillStyle = '#9b0f16';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 84px Georgia, serif';
    ctx.fillText(BANNER_TEXT[0] ?? '', c.width / 2, 100);
    ctx.font = '700 66px Georgia, serif';
    ctx.fillText(BANNER_TEXT[1] ?? '', c.width / 2, 190);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  })();
  // pivot at the top edge, so it unrolls downward
  const bannerGeo = new THREE.PlaneGeometry(BANNER_W, BANNER_H, 32, 4).translate(0, -BANNER_H / 2, 0);
  const bannerBase = Float32Array.from((bannerGeo.attributes.position as THREE.BufferAttribute).array);
  const banner = new THREE.Mesh(
    bannerGeo,
    new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide, toneMapped: false, transparent: true }),
  );
  banner.renderOrder = 12; // after the glass, so the glass haze does not wash it out
  banner.visible = false;
  globe.add(banner);
  const poleGeo = new THREE.CylinderGeometry(0.009, 0.009, 1, 8).translate(0, 0.5, 0); // base at the origin
  const poles = [new THREE.Mesh(poleGeo, wood), new THREE.Mesh(poleGeo, wood)];
  const knobs = [new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), gold), new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), gold)];
  for (const p of [...poles, ...knobs]) {
    p.visible = false;
    globe.add(p);
  }

  // ---------- where things go (globe frame) ----------
  const rocketRest = new THREE.Vector3(-1.0, floorY + ROCKET_HALF, 0.15);
  const hatch = new THREE.Vector3(-0.88, floorY, 0.3);
  const bannerAt = new THREE.Vector3(0, BANNER_TOP, 0.38);
  const astroSpot = new THREE.Vector3(0.95, floorY, 0.45);

  const Y = new THREE.Vector3(0, 1, 0);
  const upright = new THREE.Quaternion(); // nose up
  const start = new THREE.Vector3();
  const loopEnd = new THREE.Vector3();
  const loopTangent = new THREE.Vector3();
  const sunPos = new THREE.Vector3();
  const c1 = new THREE.Vector3();
  const c2 = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const flyQuat = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  let startAngle = 0;
  let startR = 0;
  let startY = 0;

  let t = -1; // < 0: idle

  const toLocal = (o: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 => {
    o.getWorldPosition(out);
    return globe.worldToLocal(out);
  };

  // the three laps: around the sun, widening from Earth's orbit to the edge of the system
  const loopPoint = (u: number, out: THREE.Vector3): THREE.Vector3 => {
    const a = startAngle + u * LOOPS * Math.PI * 2;
    const r = startR + (1.3 - startR) * smooth(0, 0.6, u);
    const y = THREE.MathUtils.lerp(startY, sunPos.y + 0.35, smooth(0, 1, u)) + Math.sin(u * LOOPS * Math.PI * 2) * 0.18;
    return out.set(sunPos.x + Math.cos(a) * r, y, sunPos.z + Math.sin(a) * r);
  };

  const rocketPathAt = (time: number, out: THREE.Vector3): THREE.Vector3 => {
    if (time < T_LOOPS) {
      // gentle start, then a steady pace
      const s = time / T_LOOPS;
      const u = s < 0.15 ? (s * s) / 0.3 : s - 0.075;
      return loopPoint(u / 0.925, out);
    }
    const u = smooth(T_LOOPS, T_LAND, time);
    return bezier(loopEnd, c1, c2, rocketRest, u, out);
  };

  const emit = (dt: number, rate: number): void => {
    exDebt += dt * rate;
    while (exDebt >= 1) {
      exDebt -= 1;
      const i = exCursor;
      exCursor = (exCursor + 1) % EXHAUST;
      tmp.set(0, -0.15, 0).applyQuaternion(rocket.quaternion).multiplyScalar(rocket.scale.x).add(rocket.position);
      exPos.set([tmp.x, tmp.y, tmp.z], i * 3);
      tmp.set((Math.random() - 0.5) * 0.15, -0.35, (Math.random() - 0.5) * 0.15).applyQuaternion(rocket.quaternion);
      exVel.set([tmp.x, tmp.y, tmp.z], i * 3);
      exAge[i] = 0;
    }
  };

  const updateExhaust = (dt: number): void => {
    for (let i = 0; i < EXHAUST; i++) {
      const age = (exAge[i] ?? 9) + dt;
      exAge[i] = age;
      const o = i * 3;
      for (let k = 0; k < 3; k++) exPos[o + k] = (exPos[o + k] ?? 0) + (exVel[o + k] ?? 0) * dt;
      if ((exPos[o + 1] ?? 0) < floorY) exPos[o + 1] = floorY; // smoke spreads over the snow
      const f = Math.max(0, 1 - age / 0.9);
      exCol[o] = (0.6 + 1.4 * f) * f;
      exCol[o + 1] = (0.5 + 0.6 * f) * f;
      exCol[o + 2] = 0.45 * f;
    }
    (exGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (exGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  };

  // stand upright on the floor, facing the viewer
  const standAt = (p: THREE.Vector3): void => {
    astronaut.position.copy(p);
    const cam = globe.worldToLocal(tmp2.copy(camera.position));
    astronaut.rotation.set(0, Math.atan2(cam.x - p.x, cam.z - p.z), 0);
  };

  const faceAlong = (from: THREE.Vector3, to: THREE.Vector3): void => {
    tmp.subVectors(to, from);
    if (tmp.lengthSq() > 1e-10) flyQuat.setFromUnitVectors(Y, tmp.normalize());
  };

  const hideAll = (): void => {
    rocket.visible = false;
    astronaut.visible = false;
    banner.visible = false;
    for (const p of [...poles, ...knobs]) p.visible = false;
  };

  const update = (dt: number, time: number): void => {
    updateExhaust(dt);
    if (t < 0) return;
    t += dt;

    // ---- rocket ----
    rocket.visible = true;
    let thrust = 0;
    if (t < T_LAND) {
      rocketPathAt(t, rocket.position);
      rocketPathAt(Math.max(0, t - 0.02), prev);
      faceAlong(prev, rocket.position);
      // flip upright on the way down and land tail first
      rocket.quaternion.copy(flyQuat).slerp(upright, smooth(T_LOOPS + 0.8, T_LAND - 0.3, t));
      rocket.scale.setScalar(ROCKET_SCALE * Math.min(1, 0.3 + t * 1.2));
      thrust = 1;
    } else if (t < T_BOARDED) {
      rocket.position.copy(rocketRest);
      rocket.quaternion.copy(upright);
      rocket.scale.setScalar(ROCKET_SCALE);
      thrust = 1 - smooth(T_LAND, T_LAND + 0.5, t);
    } else if (t < T_HOME) {
      // straight up, then home to wherever Earth is now
      const u = smooth(T_BOARDED, T_HOME, t);
      toLocal(earth, start);
      c1.copy(rocketRest).add(tmp.set(0, 1.4, 0));
      c2.copy(start).add(tmp.set(0, 0.8, 0.3));
      prev.copy(rocket.position);
      bezier(rocketRest, c1, c2, start, u, rocket.position);
      faceAlong(prev, rocket.position);
      rocket.quaternion.copy(upright).slerp(flyQuat, smooth(0.15, 0.4, u));
      rocket.scale.setScalar(ROCKET_SCALE * Math.max(0.05, 1 - smooth(0.75, 1, u)));
      thrust = 1;
    } else {
      hideAll();
      t = -1;
      return;
    }
    flame.visible = thrust > 0.02;
    flame.scale.set(1, (0.7 + Math.random() * 0.6) * thrust, 1);
    if (thrust > 0.1) emit(dt, 110 * thrust);

    // ---- astronaut ----
    if (t >= T_HATCH && t < T_BOARDED) {
      astronaut.visible = true;
      let walking = true;
      if (t < T_ARRIVE) tmp2.lerpVectors(hatch, astroSpot, smooth(T_HATCH, T_ARRIVE, t));
      else if (t < T_ROLLED) {
        tmp2.copy(astroSpot);
        walking = false;
      } else tmp2.lerpVectors(astroSpot, hatch, smooth(T_ROLLED, T_BOARDED - 0.2, t));
      standAt(tmp2.clone());
      const grow = Math.min(smooth(T_HATCH, T_HATCH + 0.3, t), 1 - smooth(T_BOARDED - 0.3, T_BOARDED, t));
      astronaut.scale.setScalar(ASTRO_SCALE * Math.max(0.01, grow));
      const step = walking ? Math.sin(time * 14) : 0;
      legs.forEach((leg, i) => (leg.rotation.x = step * 0.5 * (i === 0 ? 1 : -1)));
      astroBody.position.y = walking ? Math.abs(step) * 0.004 : 0;
    } else astronaut.visible = false;

    // ---- banner: poles go up, then the cloth unrolls from the top ----
    const poleUp = Math.min(smooth(T_ARRIVE - 0.4, T_ARRIVE + 0.2, t), 1 - smooth(T_ROLLED - 0.1, T_ROLLED + 0.5, t));
    const open = Math.min(smooth(T_ARRIVE + 0.2, T_UNFURLED, t), 1 - smooth(T_ROLL, T_ROLLED - 0.2, t));
    const showPoles = poleUp > 0.01;
    for (const p of [...poles, ...knobs]) p.visible = showPoles;
    banner.visible = open > 0.01;
    if (showPoles) {
      // turn the banner to the viewer, but keep it upright
      banner.position.copy(bannerAt);
      const cam = globe.worldToLocal(tmp2.copy(camera.position));
      banner.rotation.set(0, Math.atan2(cam.x - bannerAt.x, cam.z - bannerAt.z), 0);
      banner.scale.set(1, Math.max(0.02, open), 1);
      banner.updateMatrix();
      const height = (BANNER_TOP - floorY + 0.03) * poleUp;
      poles.forEach((pole, i) => {
        tmp.set(i === 0 ? -BANNER_W / 2 : BANNER_W / 2, 0, 0).applyMatrix4(banner.matrix);
        pole.position.set(tmp.x, floorY, tmp.z);
        pole.scale.set(1, height, 1);
        knobs[i]?.position.set(tmp.x, floorY + height, tmp.z);
      });
    }
    if (banner.visible) {
      const pos = bannerGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = bannerBase[i * 3] ?? 0;
        const y = bannerBase[i * 3 + 1] ?? 0;
        const edge = 1 - Math.abs(x) / (BANNER_W / 2); // held still at the poles
        pos.setZ(i, (Math.sin(x * 7 + time * 3.2) * 0.02 + Math.sin(x * 3 - time * 1.7) * 0.012 * (-y / BANNER_H)) * edge);
      }
      pos.needsUpdate = true;
    }
  };

  return {
    trigger: () => {
      if (t >= 0) return;
      toLocal(earth, start);
      toLocal(sun, sunPos);
      startAngle = Math.atan2(start.z - sunPos.z, start.x - sunPos.x);
      startR = Math.hypot(start.x - sunPos.x, start.z - sunPos.z);
      startY = start.y;
      // where the laps end, and which way the rocket is heading there
      loopPoint(1, loopEnd);
      loopPoint(0.995, tmp);
      loopTangent.subVectors(loopEnd, tmp).normalize();
      c1.copy(loopEnd).addScaledVector(loopTangent, 0.8);
      c2.copy(rocketRest).add(tmp.set(0, 1.0, 0));
      t = 0;
    },
    busy: () => t >= 0,
    update,
  };
};
