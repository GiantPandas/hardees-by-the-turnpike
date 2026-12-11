// js/traffic.js — Pooled traffic to weave through
import * as THREE from "three";
import { LANES } from "./world.js";

const CAR_COLORS = [0x00b3ff, 0xff7a1a, 0x9b30ff, 0x2fdc80, 0xffd23f, 0xff2bd6];

function buildCarBody(kind, color) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.8, roughness: 0.35 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x060612, metalness: 1, roughness: 0.1 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 });

  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };

  if (kind === "van") {
    box(2.2, 1.5, 5.4, bodyMat, 0, 1.15, 0);
    box(2.24, 0.5, 1.2, glassMat, 0, 1.55, 2.0);
  } else if (kind === "semi") {
    box(2.4, 1.7, 2.4, bodyMat, 0, 1.35, 1.8); // cab
    box(2.5, 1.9, 6.4, new THREE.MeshStandardMaterial({ color: 0x181828, metalness: 0.6, roughness: 0.5 }), 0, 1.45, -2.4); // trailer
  } else {
    box(2.1, 0.55, 4.6, bodyMat, 0, 0.62, 0);
    box(1.9, 0.6, 2.2, bodyMat, 0, 1.15, -0.2);
    box(1.96, 0.42, 1.8, glassMat, 0, 1.2, -0.2);
  }

  // Wheels
  const tireGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const wheels = [];
  const wz = kind === "semi" ? [1.6, -1.2, -2.6, -3.6] : [1.5, -1.5];
  for (const z of wz) {
    for (const x of [-1.05, 1.05]) {
      const w = new THREE.Mesh(tireGeo, darkMat);
      w.position.set(x, 0.4, z);
      g.add(w);
      wheels.push(w);
    }
  }

  // Glowing tail lights (facing the player) and faint headlights ahead
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.22, 0.32), toneMapped: false });
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.42, 1.1), toneMapped: false });
  box(0.4, 0.16, 0.06, tailMat, -0.75, kind === "van" ? 1.0 : 0.75, kind === "semi" ? 3.02 : -2.32);
  box(0.4, 0.16, 0.06, tailMat, 0.75, kind === "van" ? 1.0 : 0.75, kind === "semi" ? 3.02 : -2.32);
  // (semi's tail lights go on the trailer rear; cab faces player only via trailer)
  if (kind === "semi") {
    g.children[g.children.length - 1].position.z = -5.62;
    g.children[g.children.length - 2].position.z = -5.62;
    box(0.4, 0.16, 0.06, headMat, -0.8, 0.9, 3.02);
    box(0.4, 0.16, 0.06, headMat, 0.8, 0.9, 3.02);
  } else {
    box(0.36, 0.14, 0.06, headMat, -0.7, 0.72, 2.32);
    box(0.36, 0.14, 0.06, headMat, 0.7, 0.72, 2.32);
  }

  return { group: g, wheels };
}

export class Traffic {
  constructor(scene, count = 12, curveX = null, curveTheta = null) {
    this.scene = scene;
    this.curveX = curveX || ((z) => 0);
    this.curveTheta = curveTheta || ((z) => 0);
    this.cars = [];
    const kinds = ["sedan", "sedan", "van", "semi"];
    for (let i = 0; i < count; i++) {
      const kind = kinds[i % kinds.length];
      const color = CAR_COLORS[i % CAR_COLORS.length];
      const { group, wheels } = buildCarBody(kind, color);
      group.visible = false;
      scene.add(group);
      this.cars.push({
        group, wheels, kind,
        x: 0, z: 0, speed: 0, active: false,
        halfLen: kind === "semi" ? 5.6 : 2.5,
      });
    }
  }

  reset(truckZ) {
    for (const car of this.cars) {
      car.active = false;
      car.group.visible = false;
    }
    // Activate a handful ahead
    for (let i = 0; i < 8; i++) this._spawn(this.cars[i], truckZ, 220 + i * 40);
  }

  _spawn(car, truckZ, zOffset) {
    // Try to find a lane without a close neighbor
    let lane = LANES[(Math.random() * LANES.length) | 0];
    for (let attempt = 0; attempt < 6; attempt++) {
      const clash = this.cars.some(
        (c) => c !== car && c.active && c.lane === lane && Math.abs(c.z - (truckZ + zOffset)) < 55
      );
      if (!clash) break;
      lane = LANES[(Math.random() * LANES.length) | 0];
    }
    car.lane = lane;
    car.z = truckZ + zOffset + Math.random() * 60;
    car.x = lane + this.curveX(car.z);
    car.nearDone = false;
    car.speed = car.kind === "semi" ? 16 + Math.random() * 8 : 20 + Math.random() * 16;
    car.active = true;
    car.group.visible = true;
    car.group.position.set(car.x, 0, car.z);
    car.group.rotation.y = this.curveTheta(car.z);
  }

  /** Returns { crashed, near } for this frame. */
  update(dt, truckZ, playerX, playerHalfLen = 2.7) {
    let crashed = false;
    const near = [];

    // Swept z-span so fast frames can't tunnel past cars
    const prevZ = this._prevZ === undefined ? truckZ : this._prevZ;
    this._prevZ = truckZ;
    const zLo = Math.min(prevZ, truckZ);
    const zHi = Math.max(prevZ, truckZ);

    for (const car of this.cars) {
      if (!car.active) continue;
      car.z += car.speed * dt;
      car.x = car.lane + this.curveX(car.z);
      car.group.position.set(car.x, 0, car.z);
      car.group.rotation.y = this.curveTheta(car.z);

      // Recycle when far behind or far ahead (spawned too close after a reset)
      if (car.z < truckZ - 80 || car.z > truckZ + 620) {
        this._spawn(car, truckZ, 380 + Math.random() * 160);
        continue;
      }
      if (car.z < truckZ - 20) car.nearDone = false;

      // Collision + near-miss checks over the whole travelled span
      const dx = Math.abs(car.x - playerX);
      const crashT = car.halfLen + playerHalfLen - 1.2;
      if (car.z >= zLo - crashT && car.z <= zHi + crashT && dx < 1.95) {
        crashed = true;
      } else if (!car.nearDone &&
                 car.z >= zLo - 4.5 && car.z <= zHi + 4.5 && dx < 3.3) {
        // Squeaked through without touching: near miss!
        car.nearDone = true;
        near.push(car);
      }

      // Wheel spin
      for (const w of car.wheels) w.rotation.x += (car.speed / 0.4) * dt;
    }
    return { crashed, near };
  }

  /** Random honk when the player is drafting close behind traffic. */
  maybeHorn(truckZ, playerX) {
    for (const car of this.cars) {
      if (car.active && car.z - truckZ > 2 && car.z - truckZ < 14 && Math.abs(car.x - playerX) < 2.2) {
        return true;
      }
    }
    return false;
  }
}