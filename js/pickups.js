// js/pickups.js — Biscuits, burgers, coffee, gas cans + particle bursts
import * as THREE from "three";
import { LANES } from "./world.js";

const KINDS = ["biscuit", "burger", "coffee", "gas"];
const KIND_COLORS = {
  biscuit: 0xffc400,
  burger: 0xff7a1a,
  coffee: 0x00e5ff,
  gas: 0x39ff88,
};
const KIND_WEIGHTS = { biscuit: 0.34, burger: 0.2, coffee: 0.16, gas: 0.3 };

function buildItem(kind) {
  const g = new THREE.Group();
  const mat = (color, emissive = 0x000000, ei = 0.5) =>
    new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: ei, roughness: 0.5 });

  if (kind === "biscuit") {
    const bunMat = mat(0xd9a066, 0x552b00, 0.55);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.3 - i * 0.02, 0.32 - i * 0.02, 0.13, 14), bunMat);
      b.position.y = i * 0.14;
      g.add(b);
    }
    const butter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.14), mat(0xfff0a0, 0x886600, 0.8));
    butter.position.y = 0.42;
    butter.rotation.y = 0.6;
    g.add(butter);
  } else if (kind === "burger") {
    const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.12, 14), mat(0xe0a35c, 0x442200, 0.5));
    bottom.position.y = -0.18;
    g.add(bottom);
    const patty = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.11, 14), mat(0x5b3220, 0x220e00, 0.5));
    patty.position.y = -0.06;
    g.add(patty);
    const cheese = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.035, 0.62), mat(0xffc400, 0x664400, 0.8));
    cheese.position.y = 0.02;
    cheese.rotation.y = Math.PI / 4;
    g.add(cheese);
    const lettuce = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.05, 14), mat(0x3fae4a, 0x0a3311, 0.7));
    lettuce.position.y = 0.08;
    g.add(lettuce);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), mat(0xe0a35c, 0x442200, 0.5));
    top.scale.y = 0.62;
    top.position.y = 0.22;
    g.add(top);
  } else if (kind === "coffee") {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.42, 14), mat(0xf5f0e8, 0x222222, 0.3));
    g.add(cup);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.185, 0.15, 14), mat(0x8a5a33, 0x331a00, 0.5));
    sleeve.position.y = -0.02;
    g.add(sleeve);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.23, 0.06, 14), mat(0x241a12, 0x000000, 0.3));
    lid.position.y = 0.24;
    g.add(lid);
  } else {
    // Gas can
    const can = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.3), mat(0xdd2233, 0x440008, 0.7));
    g.add(can);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 8), mat(0x888899, 0x111111, 0.3));
    spout.position.set(0.12, 0.32, 0);
    g.add(spout);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 12, Math.PI), mat(0x888899, 0x111111, 0.3));
    handle.position.set(-0.05, 0.28, 0);
    g.add(handle);
  }
  return g;
}

export class Pickups {
  constructor(scene, count = 14, curveX = null) {
    this.scene = scene;
    this.curveX = curveX || ((z) => 0);
    this.items = [];
    this.time = 0;

    const ringGeo = new THREE.TorusGeometry(0.55, 0.045, 8, 24);
    for (let i = 0; i < count; i++) {
      const kind = KINDS[i % KINDS.length];
      const g = new THREE.Group();
      const item = buildItem(kind);
      item.position.y = 1.05;
      g.add(item);
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: KIND_COLORS[kind], toneMapped: false })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.25;
      g.add(ring);
      g.visible = false;
      scene.add(g);
      this.items.push({ group: g, item, ring, kind, x: 0, z: 0, active: false, phase: Math.random() * 6 });
    }

    // Biscuit-rain pool (falls from the sky during verse breaks)
    this.rain = [];
    this._rainUntil = 0;
    this._rainNext = 0;
    this._rainZ = 0;
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const item = buildItem("biscuit");
      item.position.y = 1.05;
      g.add(item);
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: KIND_COLORS.biscuit, toneMapped: false })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.25;
      g.add(ring);
      g.visible = false;
      scene.add(g);
      this.rain.push({
        group: g, item, ring, kind: "biscuit", itemKind: "biscuit",
        x: 0, z: 0, y: 0, vy: 0, active: false, phase: Math.random() * 6,
      });
    }

    // Particle burst pool
    this.bursts = [];
    const burstMat = new THREE.SpriteMaterial({
      color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(burstMat.clone());
      s.visible = false;
      scene.add(s);
      this.bursts.push({ sprite: s, life: 0 });
    }
  }

  _pickKind() {
    const r = Math.random();
    let acc = 0;
    for (const k of KINDS) {
      acc += KIND_WEIGHTS[k];
      if (r < acc) return k;
    }
    return "biscuit";
  }

  _spawn(item, z) {
    item.kind = this._pickKind();
    // Swap visual model kind lazily
    if (item.itemKind !== item.kind) {
      item.group.remove(item.item);
      item.item = buildItem(item.kind);
      item.item.position.y = 1.05;
      item.group.add(item.item);
      item.ring.material.color.setHex(KIND_COLORS[item.kind]);
      item.itemKind = item.kind;
    }
    item.x = LANES[(Math.random() * LANES.length) | 0] + this.curveX(z);
    item.z = z;
    item.active = true;
    item.group.visible = true;
    item.group.position.set(item.x, 0, item.z);
  }

  reset(truckZ) {
    for (const it of this.items) {
      it.active = false;
      it.group.visible = false;
    }
    for (let i = 0; i < 6; i++) this._spawn(this.items[i], truckZ + 160 + i * 70);
    this._nextSpawnZ = truckZ + 640;
    for (const it of this.rain) {
      it.active = false;
      it.group.visible = false;
    }
    this._rainUntil = 0;
  }

  coffeeRain(truckZ) {
    this._rainUntil = this.time + 12;
    this._rainNext = this.time;
    this._rainZ = truckZ;
  }

  _spawnRain() {
    const it = this.rain.find((x) => !x.active);
    if (!it) return;
    it.kind = Math.random() < 0.75 ? "coffee" : "burger";
    if (it.itemKind !== it.kind) {
      it.group.remove(it.item);
      it.item = buildItem(it.kind);
      it.item.position.y = 1.05;
      it.group.add(it.item);
      it.itemKind = it.kind;
    }
    it.ring.material.color.setHex(KIND_COLORS[it.kind]);
    it.x = LANES[(Math.random() * LANES.length) | 0] + this.curveX(this._rainZ + 120);
    it.z = this._rainZ + 60 + Math.random() * 260;
    it.y = 14 + Math.random() * 6;
    it.vy = -6 - Math.random() * 4;
    it.active = true;
    it.group.visible = true;
    it.group.position.set(it.x, it.y, it.z);
  }

  /** Returns collected kinds this frame. */
  update(dt, truckZ, playerX, maxZ) {
    this.time += dt;
    const collected = [];

    // Swept z-window: at boost speeds a frame can cover more than the
    // pickup radius, so compare against the whole travelled span
    const prevZ = this._prevZ === undefined ? truckZ : this._prevZ;
    this._prevZ = truckZ;
    const zLo = Math.min(prevZ, truckZ) - 2.1;
    const zHi = Math.max(prevZ, truckZ) + 2.1;

    // Biscuit rain event
    if (this.time < this._rainUntil && this.time > this._rainNext) {
      this._rainNext = this.time + 0.3;
      this._rainZ = truckZ;
      this._spawnRain();
    }

    for (const it of this.rain) {
      if (!it.active) continue;
      it.vy = Math.max(it.vy - 6 * dt, -16);
      it.y += it.vy * dt;
      if (it.y <= 0) { it.y = 0; it.vy = 0; }
      it.item.rotation.y += dt * 4;
      it.group.position.set(it.x, it.y, it.z);
      it.group.scale.setScalar(1 + Math.sin(this.time * 5 + it.phase) * 0.1);

      const dx = Math.abs(it.x - playerX);
      if (it.z >= zLo && it.z <= zHi && dx < 1.7 && it.y < 2.6) {
        it.active = false;
        it.group.visible = false;
        collected.push(it.kind);
        this._burst(it.x, it.z, KIND_COLORS[it.kind]);
      } else if (it.z < truckZ - 60) {
        it.active = false;
        it.group.visible = false;
      }
    }

    // Distance-based spawning keeps pickups flowing at a steady rate
    if (truckZ + 380 > this._nextSpawnZ) {
      const slot = this.items.find((it) => !it.active);
      if (slot) this._spawn(slot, this._nextSpawnZ);
      this._nextSpawnZ += 48 + Math.random() * 42;
    }

    for (const it of this.items) {
      if (!it.active) continue;

      it.item.rotation.y += dt * 1.6;
      it.item.position.y = 1.05 + Math.sin(this.time * 2.2 + it.phase) * 0.14;
      it.ring.scale.setScalar(1 + Math.sin(this.time * 3 + it.phase) * 0.12);

      const dx = Math.abs(it.x - playerX);
      if (it.z >= zLo && it.z <= zHi && dx < 1.7) {
        it.active = false;
        it.group.visible = false;
        collected.push(it.kind);
        this._burst(it.x, it.z, KIND_COLORS[it.kind]);
      } else if (it.z < truckZ - 60 || it.z > maxZ + 200) {
        it.active = false;
        it.group.visible = false;
      }
    }

    // Update bursts
    for (const b of this.bursts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const t = 1 - Math.max(b.life, 0) / 0.6;
      b.sprite.scale.setScalar(0.5 + t * 4.5);
      b.sprite.material.opacity = 1 - t;
      if (b.life <= 0) b.sprite.visible = false;
    }

    return collected;
  }

  _burst(x, z, color) {
    const b = this.bursts.find((bb) => bb.life <= 0) || this.bursts[0];
    b.life = 0.6;
    b.sprite.visible = true;
    b.sprite.material.color.setHex(color);
    b.sprite.material.opacity = 1;
    b.sprite.position.set(x, 1.1, z);
  }
}