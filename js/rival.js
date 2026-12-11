// js/rival.js — The Buddy Truck: races you to Hardee's
import * as THREE from "three";
import { buildTruck } from "./vehicle.js";
import { ROAD_W } from "./world.js";

export class Rival {
  constructor(scene, curveX, curveTheta, destZ) {
    this.curveX = curveX;
    this.curveTheta = curveTheta;
    this.destZ = destZ;

    // Same truck model, rival paint job
    const t = buildTruck();
    t.bodyMat.color.set(0x0b3f66);          // teal-blue body
    t.trimMat.emissive.set(0x00e5ff);       // cyan trim
    t.glowStrip.material.color.set(0x00e5ff);
    t.underLight.color.set(0x00e5ff);
    this.group = t.group;
    this.wheels = t.wheels;

    this.z = -10;
    this.lane = 4;
    this.t = 0;
    this.arrived = false;
    this.group.visible = false;
    scene.add(this.group);
  }

  reset() {
    this.z = -10;
    this.lane = 4;
    this.t = 0;
    this.arrived = false;
    this.group.visible = true;
    this.group.position.set(this.curveX(this.z) + this.lane, 0, this.z);
  }

  /** Returns true the frame it pulls into the Hardee's lot. */
  update(dt, playerZ, playerSpeed) {
    this.t += dt;
    let justArrived = false;

    if (!this.arrived) {
      // Rubber-band toward the player, plus its own slow/fast rhythm
      const gap = playerZ - this.z;
      const rhythm = 26 + Math.sin(this.t * 0.35) * 4 + Math.sin(this.t * 0.11) * 3;
      const speed = THREE.MathUtils.clamp(rhythm + gap * 0.02, 16, 50);
      this.z += speed * dt;

      // Weave across the highway like a buddy who needs the window seat
      const weave =
        3.5 * Math.sin(this.t * 0.16 + 1.2) +
        1.5 * Math.sin(this.t * 0.05);
      this.lane += (THREE.MathUtils.clamp(weave, -6.5, 6.5) - this.lane) *
        Math.min(1, dt * 1.2);

      if (this.z >= this.destZ) {
        this.arrived = true;
        justArrived = true;
      }
    } else {
      // Parked at the lot, engine off
      this.lane += (-(ROAD_W / 2 + 12) - this.lane) * Math.min(1, dt * 1.5);
    }

    const x = this.curveX(this.z) + this.lane;
    this.group.position.set(x, 0, this.z);
    this.group.rotation.y = this.curveTheta(this.z);
    for (const w of this.wheels) w.rotation.x += ((this.arrived ? 0 : 30) / 0.46) * dt;
    return justArrived;
  }

  get x() {
    return this.group.position.x;
  }
}