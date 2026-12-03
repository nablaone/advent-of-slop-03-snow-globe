// Shake the globe for too long and Earth answers: a rocket launches from Earth, lands upside down on the inside
// of the dome, and an astronaut climbs out with a banner. Then everyone goes home.
import * as THREE from 'three';

type Options = {
  globe: THREE.Object3D; // everything here lives in the globe's frame, so it moves with the glass
  camera: THREE.Camera;
  earth: THREE.Object3D;
  radius: number; // inner radius of the glass
  dot: THREE.Texture;
};

export type RocketEvent = {
  trigger: () => void;
  busy: () => boolean;
  update: (dt: number, time: number) => void;
  status: () => string | null;
};

const BANNER_TEXT = ["What's wrong with you.", 'We have Christmas on Earth'];

// timeline, seconds since the launch
const T_LAND = 3.2;
const T_HATCH = 3.8;
const T_ARRIVE = 5.2;
const T_UNFURLED = 6.2;
const T_ROLL = 18;
const T_ROLLED = 19;
const T_BOARDED = 20.4;
const T_HOME = 23.6;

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

export const createRocketEvent = ({ globe, camera, earth, radius, dot }: Options): RocketEvent => {
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4, metalness: 0.2 });
  const red = new THREE.MeshStandardMaterial({ color: 0xd0202a, roughness: 0.5 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x333840, roughness: 0.4, metalness: 0.8 });
  const glassBlue = new THREE.MeshStandardMaterial({ color: 0x66b6ff, roughness: 0.1, metalness: 0.3, emissive: 0x113355 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe0a83a, roughness: 0.15, metalness: 1 });

  // ---------- rocket: nose along +y, base at y = -0.11 ----------
  const rocket = new THREE.Group();
  {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.18, 20), white);
    rocket.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.08, 20), red);
    nose.position.y = 0.13;
    rocket.add(nose);
    const window = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 8), glassBlue);
    window.position.set(0, 0.04, 0.03);
    window.scale.z = 0.5;
    rocket.add(window);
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
  const EXHAUST = 120;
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
  const astroHand = new THREE.Vector3(0.03, 0.06, 0.03); // in astronaut space

  // ---------- banner ----------
  const BANNER_W = 1.75;
  const BANNER_H = 0.46;
  const bannerTex = (() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 268;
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
    ctx.font = '700 76px Georgia, serif';
    ctx.fillText(BANNER_TEXT[0] ?? '', c.width / 2, 98);
    ctx.font = '700 64px Georgia, serif';
    ctx.fillText(BANNER_TEXT[1] ?? '', c.width / 2, 186);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  })();
  const bannerGeo = new THREE.PlaneGeometry(BANNER_W, BANNER_H, 32, 4);
  const bannerBase = Float32Array.from((bannerGeo.attributes.position as THREE.BufferAttribute).array);
  const banner = new THREE.Mesh(bannerGeo, new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide, toneMapped: false, transparent: true }));
  banner.renderOrder = 12; // after the glass, so the glass haze does not wash it out
  banner.visible = false;
  globe.add(banner);
  const strings = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)),
    new THREE.LineBasicMaterial({ color: 0xd8d0c0 }),
  );
  strings.frustumCulled = false;
  strings.visible = false;
  globe.add(strings);

  // ---------- where things go (globe frame) ----------
  const top = new THREE.Vector3(0, 1, 0.35).normalize().multiplyScalar(radius);
  const landing = top.clone().add(new THREE.Vector3(-0.5, 0, 0)).setLength(radius - 0.005);
  const landN = landing.clone().normalize(); // outward normal at the landing spot
  const rocketRest = landing.clone().addScaledVector(landN, -ROCKET_HALF);
  const hatch = top.clone().add(new THREE.Vector3(-0.38, 0, 0)).setLength(radius - 0.005);
  const astroSpot = top.clone().add(new THREE.Vector3(0.55, 0, 0)).setLength(radius - 0.005);
  const bannerCenter = top.clone().multiplyScalar(0.56).add(new THREE.Vector3(0.03, 0, 0.1));

  const Y = new THREE.Vector3(0, 1, 0);
  const landQuat = new THREE.Quaternion().setFromUnitVectors(Y, landN.clone().negate()); // nose into the globe
  const start = new THREE.Vector3();
  const c1 = new THREE.Vector3();
  const c2 = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const flyQuat = new THREE.Quaternion();
  const m = new THREE.Matrix4();

  let t = -1; // < 0: idle

  const earthLocal = (out: THREE.Vector3): THREE.Vector3 => {
    earth.getWorldPosition(out);
    return globe.worldToLocal(out);
  };

  const placeOnPath = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, u: number): void => {
    bezier(p0, p1, p2, p3, u, rocket.position);
    bezier(p0, p1, p2, p3, Math.min(1, u + 0.01), tmp);
    if (u >= 0.99) bezier(p0, p1, p2, p3, 0.98, tmp2), dir.subVectors(rocket.position, tmp2);
    else dir.subVectors(tmp, rocket.position);
    if (dir.lengthSq() > 1e-10) flyQuat.setFromUnitVectors(Y, dir.normalize());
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
      const f = Math.max(0, 1 - age / 0.9);
      exCol[o] = (0.6 + 1.4 * f) * f;
      exCol[o + 1] = (0.5 + 0.6 * f) * f;
      exCol[o + 2] = 0.45 * f;
    }
    (exGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (exGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  };

  // stand the astronaut on the glass at a point, feet on the glass, head toward the middle, facing the viewer
  const standAt = (p: THREE.Vector3): void => {
    astronaut.position.copy(p);
    const up = tmp.copy(p).normalize().negate();
    const camLocal = globe.worldToLocal(tmp2.copy(camera.position)).sub(p).normalize();
    const fwd = camLocal.addScaledVector(up, -camLocal.dot(up)).normalize();
    const right = dir.crossVectors(up, fwd).normalize();
    m.makeBasis(right, up, fwd);
    astronaut.quaternion.setFromRotationMatrix(m);
  };

  const onSphere = (a: THREE.Vector3, b: THREE.Vector3, u: number, out: THREE.Vector3): THREE.Vector3 =>
    out.lerpVectors(a, b, u).setLength(radius - 0.005);

  const update = (dt: number, time: number): void => {
    updateExhaust(dt);
    if (t < 0) return;
    t += dt;

    // ---- rocket ----
    rocket.visible = true;
    let thrust = 0;
    if (t < T_LAND) {
      const u = smooth(0, T_LAND, t);
      c1.copy(start).add(tmp.set(0, 0.9, 0.2));
      c2.copy(rocketRest).addScaledVector(landN, -0.9);
      placeOnPath(start, c1, c2, rocketRest, u);
      // flip in the last part and come down tail first
      rocket.quaternion.copy(flyQuat).slerp(landQuat, smooth(0.55, 0.92, t / T_LAND));
      rocket.scale.setScalar(ROCKET_SCALE * Math.min(1, 0.3 + t * 1.5));
      thrust = 1;
    } else if (t < T_BOARDED) {
      rocket.position.copy(rocketRest);
      rocket.quaternion.copy(landQuat);
      rocket.scale.setScalar(ROCKET_SCALE);
      thrust = 1 - smooth(T_LAND, T_LAND + 0.5, t);
    } else if (t < T_HOME) {
      const u = smooth(T_BOARDED, T_HOME, t);
      earthLocal(start);
      c1.copy(rocketRest).addScaledVector(landN, -0.9);
      c2.copy(start).add(tmp.set(0, 0.9, 0.2));
      placeOnPath(rocketRest, c1, c2, start, u);
      // take off nose first, away from the glass
      rocket.quaternion.copy(landQuat).slerp(flyQuat, smooth(0.05, 0.3, u));
      rocket.scale.setScalar(ROCKET_SCALE * Math.max(0.05, 1 - smooth(0.75, 1, u)));
      thrust = 1;
    } else {
      rocket.visible = false;
      astronaut.visible = false;
      banner.visible = false;
      strings.visible = false;
      t = -1;
      return;
    }
    flame.visible = thrust > 0.02;
    flame.scale.set(1, (0.7 + Math.random() * 0.6) * thrust, 1);
    if (thrust > 0.1) emit(dt, 90 * thrust);

    // ---- astronaut ----
    if (t >= T_HATCH && t < T_BOARDED) {
      astronaut.visible = true;
      let walking = false;
      if (t < T_ARRIVE) {
        onSphere(hatch, astroSpot, smooth(T_HATCH, T_ARRIVE, t), tmp2);
        walking = true;
      } else if (t < T_ROLLED) tmp2.copy(astroSpot);
      else {
        onSphere(astroSpot, hatch, smooth(T_ROLLED, T_BOARDED - 0.2, t), tmp2);
        walking = true;
      }
      const p = tmp2.clone();
      standAt(p);
      const grow = Math.min(smooth(T_HATCH, T_HATCH + 0.3, t), 1 - smooth(T_BOARDED - 0.3, T_BOARDED, t));
      astronaut.scale.setScalar(ASTRO_SCALE * Math.max(0.01, grow));
      const step = walking ? Math.sin(time * 14) : 0;
      legs.forEach((leg, i) => (leg.rotation.x = step * 0.5 * (i === 0 ? 1 : -1)));
      astroBody.position.y = walking ? Math.abs(step) * 0.004 : 0;
    } else astronaut.visible = false;

    // ---- banner ----
    const open = Math.min(smooth(T_ARRIVE, T_UNFURLED, t), 1 - smooth(T_ROLL, T_ROLLED, t));
    banner.visible = open > 0.01;
    strings.visible = banner.visible;
    if (banner.visible) {
      banner.position.copy(bannerCenter);
      banner.scale.set(open, 0.3 + 0.7 * open, 1);
      globe.updateMatrixWorld();
      banner.lookAt(camera.position);
      // cloth ripple
      const pos = bannerGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = bannerBase[i * 3] ?? 0;
        const y = bannerBase[i * 3 + 1] ?? 0;
        pos.setZ(i, Math.sin(x * 7 + time * 3.2) * 0.018 + Math.sin(x * 3 - time * 1.7) * 0.012 * (0.5 - y / BANNER_H));
      }
      pos.needsUpdate = true;
      // strings: left top corner to the rocket, right top corner to the astronaut's hand
      banner.updateMatrix();
      const sp = strings.geometry.attributes.position as THREE.BufferAttribute;
      tmp.set(-BANNER_W / 2, BANNER_H / 2, 0).applyMatrix4(banner.matrix);
      sp.setXYZ(0, tmp.x, tmp.y, tmp.z);
      tmp.set(0, 0.02, 0).applyQuaternion(rocket.quaternion).add(rocket.position);
      sp.setXYZ(1, tmp.x, tmp.y, tmp.z);
      tmp.set(BANNER_W / 2, BANNER_H / 2, 0).applyMatrix4(banner.matrix);
      sp.setXYZ(2, tmp.x, tmp.y, tmp.z);
      astronaut.updateMatrix();
      tmp.copy(astroHand).applyMatrix4(astronaut.matrix);
      sp.setXYZ(3, tmp.x, tmp.y, tmp.z);
      sp.needsUpdate = true;
    }
  };

  return {
    trigger: () => {
      if (t >= 0) return;
      earthLocal(start);
      t = 0;
    },
    busy: () => t >= 0,
    update,
    status: () => {
      if (t < 0) return null;
      if (t < T_LAND) return 'Earth has launched a rocket. Something about the shaking.';
      if (t < T_HATCH) return 'The rocket has landed on the glass.';
      if (t < T_ARRIVE) return 'An astronaut is stepping outside…';
      if (t < T_ROLLED) return 'Earth has a message for you.';
      return 'The astronaut is going home.';
    },
  };
};
