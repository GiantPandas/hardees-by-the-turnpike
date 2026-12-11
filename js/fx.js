// js/fx.js — boost visuals: speed lines, exhaust plume, fire-spark trail
import * as THREE from "three";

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
    scene.add(this.lines);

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

    // Fire sparks
    this.flames = [];
    for (let i = 0; i < 30; i++) {
      const m = new THREE.SpriteMaterial({
        color: 0xffd27a, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const s = new THREE.Sprite(m);
      s.visible = false;
      scene.add(s);
      this.flames.push({ sprite: s, life: 0, vy: 0, vx: 0, vz: 0 });
    }
    this._spawnAcc = 0;
  }

  _newLine(anywhere) {
    const ang = Math.random() * Math.PI * 2;
    const r = 2.5 + Math.random() * 7;
    return {
      x: Math.cos(ang) * r,
      y: 0.4 + Math.random() * 5,
      z: anywhere ? Math.random() * 140 : 100 + Math.random() * 60,
      len: 4 + Math.random() * 8,
    };
  }

  /** glow: 0..1 — lines/plume fade in, sparks spawn while hot. */
  update(dt, truckPos, yaw, speed, glow, camPos) {
    this.time += dt;

    // Speed lines stream backward past the player
    const flow = speed * 1.8 + 25;
    for (let i = 0; i < this.lineSeed.length; i++) {
      const L = this.lineSeed[i];
      L.z -= flow * dt;
      if (L.z < -30) Object.assign(L, this._newLine(false));
      const o = i * 6;
      this.linePos[o] = L.x;
      this.linePos[o + 1] = L.y;
      this.linePos[o + 2] = truckPos.z + L.z;
      this.linePos[o + 3] = L.x;
      this.linePos[o + 4] = L.y;
      this.linePos[o + 5] = truckPos.z + L.z + L.len;
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
    this.lineMat.opacity = glow * 0.9;

    // Exhaust plume streak: capped short so it never reaches the chase cam
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const len = 1.5 + Math.min(speed, 90) * 0.04;
    this.plumeGroup.position.set(truckPos.x - fx * 2.4, 0.7, truckPos.z - fz * 2.4);
    this.plumeGroup.rotation.y = yaw;
    this.plume.scale.y = len;
    this.plume.position.z = -(len / 2 + 0.4);
    this.plumeMat.opacity = glow * (0.75 + 0.25 * Math.sin(this.time * 47));

    // Fire sparks: lag the truck so they form a comet tail
    this._spawnAcc += dt * (glow > 0.4 ? 45 : 0);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    while (this._spawnAcc >= 1) {
      this._spawnAcc -= 1;
      const f = this.flames.find((p) => p.life <= 0);
      if (!f) break;
      f.life = 0.9 + Math.random() * 0.5;
      f.vy = 0.8 + Math.random();
      f.vx = -fx * speed * 0.4 + rx * (Math.random() - 0.5) * 2;
      f.vz = -fz * speed * 0.4 + rz * (Math.random() - 0.5) * 2;
      f.sprite.visible = true;
      f.sprite.material.opacity = 1;
      f.sprite.material.color.setRGB(1, 0.82, 0.47);
      const back = 2.2 + Math.random() * 1.0;
      const side = 1.1 + (Math.random() - 0.5) * 0.4;
      f.sprite.position.set(
        truckPos.x - fx * back + rx * side,
        0.5 + Math.random() * 0.7,
        truckPos.z - fz * back + rz * side
      );
      f.sprite.scale.setScalar(0.55 + Math.random() * 0.4);
    }

    for (const f of this.flames) {
      if (f.life <= 0) continue;
      f.life -= dt;
      const t = 1 - Math.max(f.life, 0) / 1.2;
      f.sprite.position.x += f.vx * dt;
      f.sprite.position.y += f.vy * dt;
      f.sprite.position.z += f.vz * dt;
      f.sprite.scale.setScalar(Math.max(0.05, 0.8 - t * 0.6));
      // cool from gold to ember-red as it dies
      f.sprite.material.color.setRGB(
        1, Math.max(0.12, 0.82 - t * 0.7), Math.max(0.02, 0.47 - t * 0.45));
      // fade out near the camera so sparks never become white squares
      const dCam = camPos
        ? f.sprite.position.distanceTo(camPos) / 9
        : 1;
      f.sprite.material.opacity = Math.max(0, 1 - t) * Math.min(1, Math.max(0, dCam));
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
  }
}