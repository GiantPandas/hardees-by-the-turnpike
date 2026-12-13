// js/fx.js — boost visuals: speed lines, exhaust plume, fire-spark trail
import * as THREE from "three";

const MPH = 2.237;
const SUPERSONIC_MPH = 250; // ≈112 m/s — only reachable with stacked boosts

/* Vertical gradient: bright at v=0 (truck end), fading to nothing at v=1 */
function makePlumeTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 256;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, "rgba(255,255,255,0)");
  grad.addColorStop(0.35, "rgba(255,190,80,0.55)");
  grad.addColorStop(0.75, "rgba(255,120,30,0.9)");
  grad.addColorStop(1.0, "rgba(255,240,180,1)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* Soft radial glow so sparks read as embers, not squares */
function makeSparkTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.4, "rgba(255,200,120,0.8)");
  grad.addColorStop(1, "rgba(255,120,30,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class BoostFX {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;

    // Speed lines: short additive segments streaming backward past the player
    const N = 80;
    this.lineSeed = [];
    for (let i = 0; i < N; i++) this.lineSeed.push(this._newLine(true));
    this.linePos = new Float32Array(N * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.linePos, 3));
    this.lineMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(1.6, 1.2, 0.7),
      transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.lines = new THREE.LineSegments(geo, this.lineMat);
    this.lines.frustumCulled = false;
    // Lines live in camera space so they radiate from the vanishing point
    this.linesGroup = new THREE.Group();
    this.linesGroup.add(this.lines);
    scene.add(this.linesGroup);

    // Exhaust plume: a stretched additive streak trailing the truck
    this.plumeGroup = new THREE.Group();
    this.plumeMat = new THREE.MeshBasicMaterial({
      map: makePlumeTexture(), transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
      toneMapped: false, side: THREE.DoubleSide,
    });
    const plume = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1), this.plumeMat);
    plume.rotation.x = -Math.PI / 2;
    this.plume = plume;
    this.plumeGroup.add(plume);
    scene.add(this.plumeGroup);

    // Smoke puffs (normal blending: they're smoke, not fire)
    this.sparkTex = makeSparkTexture();
    this.flames = [];
    for (let i = 0; i < 30; i++) {
      const m = new THREE.SpriteMaterial({
        color: 0xffd27a, map: this.sparkTex, transparent: true,
        depthWrite: false,
      });
      const s = new THREE.Sprite(m);
      s.visible = false;
      scene.add(s);
      this.flames.push({ sprite: s, life: 0, maxLife: 1, vy: 0, vx: 0, vz: 0 });
    }
    this._spawnAcc = 0;

    // Supersonic bow wave: glowing Mach cone around the nose + boom rings
    // shed backward once past ~250 MPH. Colors above 1 so bloom picks them up.
    this.sonic = 0; // 0..1 supersonic intensity, recomputed each update()
    this.coneMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.9, 2.6, 3.4),
      transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
      toneMapped: false, side: THREE.DoubleSide,
    });
    const cone = new THREE.ConeGeometry(2.4, 7, 40, 1, true);
    this.cone = new THREE.Mesh(cone, this.coneMat);
    this.cone.rotation.x = Math.PI / 2; // apex points forward (+Z local)
    this.cone.position.z = -0.7;        // apex lands on the nose, body trails back
    this.cone.frustumCulled = false;
    this.bowGroup = new THREE.Group();
    this.bowGroup.add(this.cone);
    this.bowGroup.visible = false;
    scene.add(this.bowGroup);

    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.92, 1, 48);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.1, 2.8, 3.6),
        transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
        toneMapped: false, side: THREE.DoubleSide,
      });
      const r = new THREE.Mesh(ringGeo, m);
      r.visible = false;
      r.frustumCulled = false;
      scene.add(r);
      this.rings.push({ mesh: r, life: 0, str: 0 });
    }
    this._ringAcc = 0;
  }

  _newLine(anywhere) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.55 + Math.random() * 0.45;
    let ux = Math.cos(a) * r;
    let uy = Math.sin(a) * r * 0.8;
    let uz = 0.3 + Math.random() * 0.25;
    const n = Math.hypot(ux, uy, uz);
    ux /= n; uy /= n; uz /= n;
    return {
      ux, uy, uz,
      len: 4 + Math.random() * 8,
      s: anywhere ? Math.random() * 220 : Math.random() * 12,
    };
  }

  /** glow: 0..1 — lines/plume fade in, sparks spawn while hot. */
  update(dt, truckPos, yaw, speed, glow, camera) {
    this.time += dt;

    // Speed lines: camera-space warp streaks radiating from an anchor
    // ABOVE the horizon, flowing outward past the camera
    this.linesGroup.position.copy(camera.position);
    this.linesGroup.quaternion.copy(camera.quaternion);
    const flow = speed * 1.8 + 25;
    const sl0 = 0.6 + speed * 0.02; // streak length scales with speed
    const AX = 0, AY = 14, AZ = -80;
    for (let i = 0; i < this.lineSeed.length; i++) {
      const L = this.lineSeed[i];
      L.s += flow * dt;
      let pz = AZ + L.uz * L.s;
      if (pz > 10) {
        Object.assign(L, this._newLine(false));
        pz = AZ + L.uz * L.s;
      }
      const px = AX + L.ux * L.s;
      const py = AY + L.uy * L.s;
      const sl = L.len * sl0;
      const o = i * 6;
      this.linePos[o] = px;
      this.linePos[o + 1] = py;
      this.linePos[o + 2] = pz;
      this.linePos[o + 3] = px + L.ux * sl;
      this.linePos[o + 4] = py + L.uy * sl;
      this.linePos[o + 5] = pz + L.uz * sl;
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
    this.lineMat.opacity = glow * 0.9;

    // Exhaust exits the top of the smokestack
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const ex = truckPos.x + rx * 1.14 - fx * 0.6;
    const ez = truckPos.z + rz * 1.14 - fz * 0.6;
    const ey = 2.55;

    // Fire streak stays at road level behind the bumper (capped clear of the cam)
    const len = 1.5 + Math.min(speed, 90) * 0.04;
    this.plumeGroup.position.set(truckPos.x - fx * 2.4, 0.7, truckPos.z - fz * 2.4);
    this.plumeGroup.rotation.y = yaw;
    this.plume.scale.y = len;
    this.plume.position.z = -(len / 2 + 0.4);
    this.plumeMat.opacity = glow * (0.75 + 0.25 * Math.sin(this.time * 47));

    // Supersonic bow wave: cone wraps nose→tail past 250 MPH, boom rings
    // spawn at the nose and stay in world space, so the truck outruns them
    const sonic = THREE.MathUtils.clamp(
      (speed * MPH - SUPERSONIC_MPH) / 60, 0, 1); // full intensity at 310 MPH
    this.sonic = sonic;
    if (sonic > 0.01) {
      this.bowGroup.visible = true;
      this.bowGroup.position.set(truckPos.x, 0, truckPos.z);
      this.bowGroup.rotation.y = yaw;
      const w = 0.75 + sonic * 0.45;
      this.cone.scale.set(w, 0.9 + sonic * 0.35, w);
      this.coneMat.opacity =
        sonic * (0.3 + 0.12 * Math.sin(this.time * 41)); // shock flicker
      this._ringAcc += dt / 0.16; // one ring every ~0.16s while supersonic
      while (this._ringAcc >= 1) {
        this._ringAcc -= 1;
        const r = this.rings.find((p) => p.life <= 0);
        if (!r) break;
        r.life = 0.9;
        r.str = sonic;
        r.mesh.position.set(truckPos.x + fx * 2.8, 1.3, truckPos.z + fz * 2.8);
        r.mesh.rotation.y = yaw;
        r.mesh.visible = true;
      }
    } else {
      this.bowGroup.visible = false;
      this._ringAcc = 0;
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const t = 1 - Math.max(r.life, 0) / 0.9; // birth → death
      r.mesh.scale.setScalar(0.6 + t * 7);
      r.mesh.material.opacity =
        (1 - t) * (1 - t) * 0.8 * Math.max(r.str, 0.25);
      if (r.life <= 0) r.mesh.visible = false;
    }

    // Smoke puffs: puff from the stack top, rise, expand and cool to gray
    this._spawnAcc += dt * (glow > 0.4 ? 22 : 0);
    while (this._spawnAcc >= 1) {
      this._spawnAcc -= 1;
      const f = this.flames.find((p) => p.life <= 0);
      if (!f) break;
      f.life = 1.4 + Math.random() * 0.6;
      f.maxLife = f.life;
      f.vy = 1.5 + Math.random() * 1.5;
      // Mostly carried along with the truck so puffs linger and darken
      f.vx = fx * speed * 0.85 + rx * (Math.random() - 0.5) * 0.8;
      f.vz = fz * speed * 0.85 + rz * (Math.random() - 0.5) * 0.8;
      f.sprite.visible = true;
      f.sprite.material.opacity = 1;
      f.sprite.material.color.setRGB(0.95, 0.62, 0.38); // warm at birth
      f.sprite.position.set(
        ex + (Math.random() - 0.5) * 0.3,
        ey + Math.random() * 0.2,
        ez + (Math.random() - 0.5) * 0.3
      );
      f.sprite.scale.setScalar(0.5 + Math.random() * 0.3);
    }

    for (const f of this.flames) {
      if (f.life <= 0) continue;
      f.life -= dt;
      const t = 1 - Math.max(f.life, 0) / f.maxLife;
      f.sprite.position.x += f.vx * dt;
      f.sprite.position.y += f.vy * dt;
      f.sprite.position.z += f.vz * dt;
      f.sprite.scale.setScalar(0.5 + t * 1.5); // puffs expand as they rise
      // cool fast: warm at the lip, near-black by t≈0.25 (oldest puffs)
      const tc = Math.min(1, t * 4);
      f.sprite.material.color.setRGB(
        0.95 - tc * 0.88, 0.62 - tc * 0.55, 0.38 - tc * 0.29);
      // hold opacity while darkening, fade only near the end
      const fade = Math.min(1, Math.max(0, (1 - t) / 0.6));
      // fade out near the camera so puffs never blob the lens
      const dCam = camera
        ? f.sprite.position.distanceTo(camera.position) / 9
        : 1;
      f.sprite.material.opacity = fade * Math.min(1, Math.max(0, dCam));
      if (f.life <= 0) f.sprite.visible = false;
    }
  }

  reset() {
    this.lineMat.opacity = 0;
    this.plumeMat.opacity = 0;
    this._spawnAcc = 0;
    for (const f of this.flames) {
      f.life = 0;
      f.sprite.visible = false;
    }
    this.sonic = 0;
    this.coneMat.opacity = 0;
    this.bowGroup.visible = false;
    this._ringAcc = 0;
    for (const r of this.rings) {
      r.life = 0;
      r.mesh.visible = false;
    }
  }
}