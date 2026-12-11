// js/vehicle.js — The player's neon pickup truck
import * as THREE from "three";

export function buildTruck() {
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2a1245, metalness: 0.85, roughness: 0.32 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0a0a14, metalness: 0.6, roughness: 0.5 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xbfc8dd, metalness: 1.0, roughness: 0.22 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x060612, metalness: 1.0, roughness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: 0xff2bd6, emissiveIntensity: 1.7, toneMapped: false,
  });

  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };

  // Main body / chassis
  box(2.3, 0.5, 5.2, bodyMat, 0, 0.62, 0);
  // Hood
  box(2.2, 0.34, 1.5, bodyMat, 0, 1.02, 1.75);
  // Cab
  box(2.1, 0.78, 1.9, bodyMat, 0, 1.36, 0.1);
  // Window band (slightly proud of the cab so it reads as glass)
  box(2.16, 0.46, 1.5, glassMat, 0, 1.46, 0.12);
  // Bed walls + tailgate
  box(0.14, 0.56, 2.3, bodyMat, -1.08, 1.06, -1.45);
  box(0.14, 0.56, 2.3, bodyMat, 1.08, 1.06, -1.45);
  box(2.3, 0.56, 0.14, bodyMat, 0, 1.06, -2.55);
  // Bed inner floor accent (neon trim strip)
  box(1.9, 0.04, 2.1, trimMat, 0, 0.9, -1.45);
  // Bumpers
  box(2.36, 0.3, 0.26, chromeMat, 0, 0.5, 2.66);
  box(2.36, 0.3, 0.26, chromeMat, 0, 0.5, -2.66);
  // Grille glow
  box(1.5, 0.34, 0.06, new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: 0x00e5ff, emissiveIntensity: 1.6, toneMapped: false,
  }), 0, 0.86, 2.63);
  // Side neon trim strips
  box(0.05, 0.08, 4.6, trimMat, -1.17, 0.62, 0);
  box(0.05, 0.08, 4.6, trimMat, 1.17, 0.62, 0);
  // Roof light bar (amber)
  box(1.3, 0.14, 0.2, new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: 0xffa030, emissiveIntensity: 1.9, toneMapped: false,
  }), 0, 1.82, 0.95);
  // Roll bar behind cab
  for (const x of [-0.8, 0.8]) {
    const rb = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), chromeMat);
    rb.position.set(x, 1.95, -0.85);
    g.add(rb);
  }
  const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 8), chromeMat);
  cross.rotation.z = Math.PI / 2;
  cross.position.set(0, 2.38, -0.85);
  g.add(cross);
  // Exhaust stack
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.7, 10), chromeMat);
  stack.position.set(1.14, 1.7, -0.6);
  g.add(stack);
  // Antenna
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 4), darkMat);
  ant.position.set(-0.9, 2.3, -0.2);
  g.add(ant);

  // Head + tail lights
  const headMat = new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: 0xfff2c0, emissiveIntensity: 2.4, toneMapped: false,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: 0xff2233, emissiveIntensity: 1.1, toneMapped: false,
  });
  const headlights = [];
  for (const x of [-0.82, 0.82]) {
    headlights.push(box(0.36, 0.18, 0.07, headMat, x, 0.98, 2.62));
  }
  for (const x of [-0.95, 0.95]) {
    box(0.3, 0.2, 0.07, tailMat, x, 1.0, -2.63);
  }

  // Wheels (geometry pre-rotated so spinning on X works cleanly)
  const tireGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.36, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 });
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: 0x00e5ff, emissiveIntensity: 1.5, toneMapped: false,
  });
  const wheels = [];
  for (const [x, z] of [[-1.14, 1.6], [1.14, 1.6], [-1.14, -1.6], [1.14, -1.6]]) {
    const w = new THREE.Group();
    w.add(new THREE.Mesh(tireGeo, tireMat));
    w.add(new THREE.Mesh(hubGeo, hubMat));
    w.position.set(x, 0.46, z);
    g.add(w);
    wheels.push(w);
  }

  // Underglow: emissive strip + point light
  const glowStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 4.8),
    new THREE.MeshBasicMaterial({
      color: 0xff2bd6, transparent: true, opacity: 0.22,
      toneMapped: false, depthWrite: false,
    })
  );
  glowStrip.rotation.x = -Math.PI / 2;
  glowStrip.position.y = 0.1;
  g.add(glowStrip);
  const underLight = new THREE.PointLight(0xff2bd6, 4, 8, 1.8);
  underLight.position.set(0, 0.35, 0);
  g.add(underLight);

  // Headlight spotlights
  const spots = [];
  for (const x of [-0.82, 0.82]) {
    const s = new THREE.SpotLight(0xfff0c8, 90, 90, 0.46, 0.55, 1.4);
    s.position.set(x, 0.95, 2.4);
    const tgt = new THREE.Object3D();
    tgt.position.set(x * 1.6, 0.2, 40);
    g.add(tgt);
    s.target = tgt;
    g.add(s);
    spots.push(s);
  }

  return {
    group: g,
    wheels,
    tailMat,
    trimMat,
    underLight,
    glowStrip,
    spots,
    bodyMat,
  };
}