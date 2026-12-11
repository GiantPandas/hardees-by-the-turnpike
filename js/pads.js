// js/pads.js — Nitro boost pads on the racing line
import * as THREE from "three";
import { LANES } from "./world.js";

export class Pads {
  constructor(scene, count = 6, curveX = null) {
    this.curveX = curveX || ((z) => 0);
    this.items = [];
    this.time = 0;

    // Flat arrowhead pointing down-road (+Z)
    const coneGeo = new THREE.ConeGeometry(0.95, 1.7, 4);
    coneGeo.rotateX(Math.PI / 2);
    coneGeo.scale(1, 0.16, 1);

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.25, 1.5, 1.6), toneMapped: false,
      });
      const g = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const c = new THREE.Mesh(coneGeo, mat);
        c.position.set(0, 0.06, k * 2.2 - 2.2);
        g.add(c);
      }
      g.visible = false;
      scene.add(g);
      this.items.push({ group: g, mat, x: 0, z: 0, active: false, cooled: false });
    }
    this._nextZ = 300;
  }

  reset(truckZ) {
    for (const it of this.items) {
      it.active = false;
      it.cooled = false;
      it.group.visible = false;
    }
    this._nextZ = truckZ + 300;
  }

  _spawn(z) {
    const it = this.items.find((x) => !x.active);
    if (!it) return null;
    it.x = LANES[(Math.random() * LANES.length) | 0] + this.curveX(z);
    it.z = z;
    it.active = true;
    it.cooled = false;
    it.group.visible = true;
    it.group.position.set(it.x, 0, it.z);
    it.group.rotation.y = 0;
    it.group.scale.setScalar(1);
    return it;
  }

  /** Returns the pad triggered this frame (or null). */
  update(dt, truckZ, playerX) {
    this.time += dt;
    let triggered = null;

    if (truckZ + 380 > this._nextZ) {
      this._spawn(this._nextZ);
      this._nextZ += 260 + Math.random() * 160;
    }

    for (const it of this.items) {
      if (!it.active) continue;

      if (!it.cooled) {
        const pulse = 1 + Math.sin(this.time * 6 + it.z) * 0.12;
        it.group.scale.setScalar(pulse);
        if (Math.abs(it.z - truckZ) < 2.6 && Math.abs(it.x - playerX) < 1.9) {
          it.cooled = true;
          it.mat.color.set(new THREE.Color(1.6, 1.7, 1.7)); // white-hot flash
          triggered = it;
        }
      }

      if (it.z < truckZ - 40) {
        it.active = false;
        it.group.visible = false;
      }
    }
    return triggered;
  }
}