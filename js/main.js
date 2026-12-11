// js/main.js — HARDEE'S BY THE TURNPIKE : neon highway driving game
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

import { World } from "./world.js";
import { buildTruck } from "./vehicle.js";
import { Traffic } from "./traffic.js";
import { Pickups } from "./pickups.js";
import { Rival } from "./rival.js";
import { AudioEngine } from "./audio.js";
import { LyricHUD } from "./lyrics.js";

/* ================= constants ================= */
const params = new URLSearchParams(location.search);
const DEST_Z = 4000;            // Hardee's is this many meters away
const MPH = 2.237;
const BASE_FOV = 62;

/* ================= renderer / scene ================= */
const app = document.getElementById("app");
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x0a0118, 60, 460);

const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.1, 3000);
camera.position.set(0, 4.6, -9);

// Lighting: night scene — mostly emissive/neon, but keep some shape-giving light
scene.add(new THREE.AmbientLight(0x36245a, 1.1));
const hemi = new THREE.HemisphereLight(0x4a2a7a, 0x0a0618, 0.7);
scene.add(hemi);
const moon = new THREE.DirectionalLight(0x8899ff, 0.9);
moon.position.set(-6, 12, -8);
scene.add(moon);

// Post-processing: bloom makes all the neon sing
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
if (!params.has("nobloom")) {
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.5, 0.4, 0.65
  );
  composer.addPass(bloom);
}
composer.addPass(new OutputPass());

/* ================= game objects ================= */
const world = new World(scene, DEST_Z);
const truck = buildTruck();
scene.add(truck.group);
const traffic = new Traffic(scene, 12, world.curveX, world.curveTheta);
const pickups = new Pickups(scene, 14, world.curveX);
const rival = new Rival(scene, world.curveX, world.curveTheta, DEST_Z);
const audio = new AudioEngine();
const lyricHUD = new LyricHUD(DEST_Z);

lyricHUD.onSection = (sec) => {
  if (sec.toast) showToast(sec.toast);
  audio.chime();
  // Verse breaks drop biscuits from the sky
  if (sec.tag === "VERSE 2" || sec.tag === "BRIDGE" || sec.tag === "FINAL CHORUS") {
    setTimeout(() => {
      if (S.mode !== "playing") return;
      pickups.biscuitRain(S.z);
      audio.chime();
      showToast("🍪 BISCUIT RAIN — GRAB 'EM ALL", 2200);
    }, 2500);
  }
};

/* ================= game state ================= */
const S = {
  mode: "menu",          // menu | playing | paused | win | over
  time: 0,
  x: 0,
  z: 0,
  speed: 0,
  steer: 0,
  throttle: 0,
  fuel: 100,
  score: 0,
  counts: { biscuit: 0, burger: 0, coffee: 0, gas: 0 },
  boostUntil: -1,
  invulnUntil: -1,
  shake: 0,
  elapsed: 0,
  outOfFuelTimer: 0,
  rivalArrived: false,
};

const input = { left: false, right: false, gas: false, brake: false };

/* ================= DOM refs ================= */
const $ = (id) => document.getElementById(id);
const hud = $("hud"), overlay = $("overlay");
const elScore = $("score"), elSpeed = $("speed"), elDist = $("distance");
const elFuel = $("fuelFill"), elFuelLabel = $("fuelLabel");
const elToast = $("toast"), elBoost = $("boostBadge");
const elCount = {
  biscuit: $("cBiscuit"), burger: $("cBurger"), coffee: $("cCoffee"), gas: $("cGas"),
};

let toastTimer = null;
function showToast(text, ms = 2200) {
  elToast.textContent = text;
  elToast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elToast.classList.remove("show"), ms);
}

function showPanel(name) {
  for (const p of ["startPanel", "pausePanel", "winPanel", "losePanel"]) {
    $(p).classList.toggle("hidden", p !== name);
  }
  overlay.classList.remove("gone");
}
function hideOverlay() {
  overlay.classList.add("gone");
}

/* ================= input ================= */
window.addEventListener("keydown", (e) => {
  switch (e.code) {
    case "ArrowLeft": case "KeyA": input.left = true; e.preventDefault(); break;
    case "ArrowRight": case "KeyD": input.right = true; e.preventDefault(); break;
    case "ArrowUp": case "KeyW": input.gas = true; e.preventDefault(); break;
    case "ArrowDown": case "KeyS": input.brake = true; e.preventDefault(); break;
    case "KeyP": case "Escape":
      if (S.mode === "playing") pauseGame();
      else if (S.mode === "paused") resumeGame();
      break;
    case "KeyM":
      audio.setMuted(!audio.muted);
      showToast(audio.muted ? "🔇 MUTED" : "🔊 SOUND ON", 900);
      break;
    case "KeyN": {
      const idx = audio.toggleTrack();
      if (idx >= 0) showToast(`🎶 REMIX ${idx + 1}`, 1200);
      break;
    }
  }
});
window.addEventListener("keyup", (e) => {
  switch (e.code) {
    case "ArrowLeft": case "KeyA": input.left = false; break;
    case "ArrowRight": case "KeyD": input.right = false; break;
    case "ArrowUp": case "KeyW": input.gas = false; break;
    case "ArrowDown": case "KeyS": input.brake = false; break;
  }
});

// Touch controls — only on true touch devices
const isTouch = ("ontouchstart" in window || navigator.maxTouchPoints > 0) &&
  window.matchMedia("(pointer: coarse)").matches;
if (isTouch) $("touch").classList.remove("hidden");
function bindTouch(id, key) {
  const el = $(id);
  const on = (e) => { e.preventDefault(); input[key] = true; };
  const off = (e) => { e.preventDefault(); input[key] = false; };
  el.addEventListener("pointerdown", on);
  el.addEventListener("pointerup", off);
  el.addEventListener("pointercancel", off);
  el.addEventListener("pointerleave", off);
}
bindTouch("tLeft", "left");
bindTouch("tRight", "right");
bindTouch("tGas", "gas");
bindTouch("tBrake", "brake");

document.addEventListener("visibilitychange", () => {
  if (document.hidden && S.mode === "playing") pauseGame();
});

/* ================= flow control ================= */
function startGame() {
  audio.init().then(async () => {
    await audio.loadTracks();
    if (!audio.current) audio.playTrackRandom(2);
    $("hint").classList.remove("hidden");
    setTimeout(() => $("hint").classList.add("hidden"), 6000);
  });

  S.mode = "playing";
  S.x = 0; S.z = 0; S.speed = 16; S.steer = 0;
  S.fuel = 100; S.score = 0;
  S.counts = { biscuit: 0, burger: 0, coffee: 0, gas: 0 };
  S.boostUntil = -1; S.invulnUntil = -1;
  S.shake = 0; S.elapsed = 0; S.outOfFuelTimer = 0;

  truck.group.position.set(0, 0, 0);
  truck.group.rotation.set(0, 0, 0);
  truck.group.visible = true;

  world.reset();
  traffic.reset(0);
  pickups.reset(0);
  rival.reset();
  S.rivalArrived = false;
  lyricHUD.reset();

  hud.classList.remove("hidden");
  hideOverlay();
}

function pauseGame() {
  S.mode = "paused";
  audio.suspend();
  showPanel("pausePanel");
}
function resumeGame() {
  S.mode = "playing";
  audio.resume();
  hideOverlay();
}

function winGame() {
  S.mode = "win";
  audio.chime();
  const playerFirst = rival.z < DEST_Z;
  if (playerFirst) S.score += 250;
  const raceLine = playerFirst
    ? "🏁 FIRST TO THE BISCUITS — +250"
    : "🚚 The buddy truck beat you to the lot. Still eating.";
  const stats = [
    `🍪 Biscuits: ${S.counts.biscuit} &nbsp; 🍔 Burgers: ${S.counts.burger} &nbsp; ☕ Coffee: ${S.counts.coffee} &nbsp; ⛽ Gas: ${S.counts.gas}`,
    `Score: <b style="color:#ffc400">${S.score}</b> &nbsp;·&nbsp; Time: ${S.elapsed.toFixed(1)}s &nbsp;·&nbsp; Tank left: ${Math.max(0, S.fuel).toFixed(0)}%`,
    raceLine,
  ];
  $("winStats").innerHTML = stats.join("<br/>");
  $("winLyrics").innerHTML =
    "“Some folks got landmarks. Some folks got signs.<br/>We got a Hardee's and a whole lotta highway miles.”";
  setTimeout(() => showPanel("winPanel"), 900);
}

function loseGame() {
  S.mode = "over";
  $("loseStats").innerHTML =
    `Score: <b style="color:#ffc400">${S.score}</b> &nbsp;·&nbsp; Distance: ${(S.z / 1609).toFixed(2)} mi of ${ (DEST_Z / 1609).toFixed(1) } mi<br/>` +
    `🍪 ${S.counts.biscuit} &nbsp; 🍔 ${S.counts.burger} &nbsp; ☕ ${S.counts.coffee} &nbsp; ⛽ ${S.counts.gas}`;
  showPanel("losePanel");
}

$("startBtn").addEventListener("click", startGame);
$("resumeBtn").addEventListener("click", resumeGame);
$("againBtn").addEventListener("click", startGame);
$("retryBtn").addEventListener("click", startGame);

/* ================= simulation ================= */
const clock = new THREE.Clock();
let menuAngle = 0;

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);

  if (S.mode === "playing") {
    stepSimulation(dt);
  } else if (S.mode === "menu") {
    // Slow orbit around the parked truck
    menuAngle += dt * 0.22;
    camera.position.set(Math.sin(menuAngle) * 10, 3.6, Math.cos(menuAngle) * 10);
    camera.lookAt(0, 1.2, 0);
    world.update(0, camera.position);
  } else if (S.mode === "win" || S.mode === "over") {
    // Coast to a stop behind the overlay
    S.speed = Math.max(0, S.speed - 18 * dt);
    S.z += S.speed * dt;
    truck.group.position.set(world.curveX(S.z) + S.x, 0, S.z);
    followCamera(dt);
    world.update(S.z, camera.position);
  }

  composer.render();
});

function stepSimulation(dt) {
  S.time += dt;
  S.elapsed += dt;

  const boosted = S.time < S.boostUntil;
  const outOfFuel = S.fuel <= 0;

  // Throttle / speed
  S.throttle = input.gas && !outOfFuel ? 1 : 0;
  const maxSpeed = boosted ? 58 : 46;
  if (outOfFuel) {
    S.speed = Math.max(0, S.speed - 9 * dt);
  } else if (input.brake) {
    S.speed = Math.max(6, S.speed - 28 * dt);
  } else if (input.gas) {
    S.speed = Math.min(maxSpeed, S.speed + 15 * dt);
  } else if (S.speed < 20) {
    S.speed += 7 * dt; // auto-cruise
  } else {
    S.speed = Math.max(20, S.speed - 3 * dt);
  }

  // Steering — screen-space: the chase cam looks down +Z, so screen-right is world -X
  const steerInput = (input.right ? 1 : 0) + (input.left ? -1 : 0);
  S.steer += (steerInput - S.steer) * Math.min(1, dt * 9);
  S.x -= S.steer * (9 + S.speed * 0.14) * dt;
  S.x = THREE.MathUtils.clamp(S.x, -6.9, 6.9);
  S.z += S.speed * dt;
  const wx = world.curveX(S.z) + S.x;

  // Truck pose: ride the road tangent, lean into curves, bank into steering
  const tg = truck.group;
  const th = world.curveTheta(S.z);
  tg.position.set(wx, 0, S.z);
  tg.rotation.z = S.steer * 0.1 - th * 0.4;
  tg.rotation.y = th - S.steer * 0.055;
  const targetPitch = input.brake ? 0.03 : S.throttle ? -0.018 : 0;
  tg.rotation.x += (targetPitch - tg.rotation.x) * Math.min(1, dt * 6);

  for (const w of truck.wheels) w.rotation.x += (S.speed / 0.46) * dt;
  truck.tailMat.emissiveIntensity = input.brake ? 3.2 : 1.1;
  tg.visible = S.time < S.invulnUntil ? Math.floor(S.time * 14) % 2 === 0 : true;

  // Fuel
  if (!outOfFuel) {
    S.fuel -= (0.5 + S.throttle * 0.72 + (boosted ? 0.5 : 0)) * dt;
    if (S.fuel <= 20) audio.lowFuelBeep();
    if (S.fuel <= 0) {
      S.fuel = 0;
      showToast("⛽ TANK ON E — ENGINE DYING", 2600);
    }
  }
  if (outOfFuel && S.speed <= 0.5) {
    S.outOfFuelTimer += dt;
    if (S.outOfFuelTimer > 1.4) { loseGame(); return; }
  }

  // Traffic + collisions
  const crashed = traffic.update(dt, S.z, wx);
  if (crashed && S.time > S.invulnUntil) {
    S.speed *= 0.35;
    S.shake = 1;
    S.invulnUntil = S.time + 1.6;
    audio.crash();
    showToast("💥 WOAH — EASY ON THE BUMPER", 1400);
  }
  if (traffic.maybeHorn(S.z, wx)) audio.horn();

  // Pickups
  const collected = pickups.update(dt, S.z, wx, S.z + 600);
  for (const kind of collected) {
    S.counts[kind]++;
    if (kind === "biscuit") { S.score += 100; }
    if (kind === "burger") { S.score += 150; }
    if (kind === "coffee") {
      S.score += 200;
      S.boostUntil = S.time + 3.5;
      elBoost.classList.remove("hidden");
      audio.boostSfx();
      showToast("☕ COFFEE KEEPING YOU BREATHING", 1600);
      setTimeout(() => elBoost.classList.add("hidden"), 3400);
    }
    if (kind === "gas") {
      S.score += 50;
      S.fuel = Math.min(100, S.fuel + 32);
      showToast("⛽ TANK UP", 1200);
    }
    audio.pickup(kind);
  }

  // Buddy truck race
  const justArrived = rival.update(dt, S.z, S.speed);
  if (justArrived && !S.rivalArrived) {
    S.rivalArrived = true;
    showToast("🚚 BUDDY TRUCK MADE IT — ORDER ANYWAY", 2200);
  }
  if (!rival.arrived) {
    const rdz = Math.abs(rival.z - S.z);
    const rdx = Math.abs(rival.x - wx);
    if (rdz < 4.2 && rdx < 2.0 && S.time > S.invulnUntil) {
      S.speed *= 0.5;
      S.shake = 0.8;
      S.invulnUntil = S.time + 1.6;
      audio.crash();
      showToast("🚚 EXCUSE ME, BUDDY!", 1400);
    }
  }

  // Shake decay
  S.shake *= Math.exp(-5.5 * dt);

  // World + camera + lyrics + HUD
  followCamera(dt);
  world.update(S.z, camera.position);
  lyricHUD.update(dt, S.z);
  updateHUD(boosted);

  // Audio
  audio.updateEngine(S.speed, S.throttle, true);

  // Win condition
  if (S.z >= DEST_Z) winGame();
}

function followCamera(dt) {
  const camTarget = new THREE.Vector3(
    world.curveX(S.z) + S.x * 0.55,
    4.6 + S.speed * 0.012,
    S.z - 8.8
  );
  camera.position.lerp(camTarget, Math.min(1, dt * 5));
  if (S.shake > 0.01) {
    camera.position.x += (Math.random() - 0.5) * S.shake * 0.5;
    camera.position.y += (Math.random() - 0.5) * S.shake * 0.4;
  }
  camera.lookAt(world.curveX(S.z + 14) + S.x * 0.7, 1.6, S.z + 14);
  const targetFov = BASE_FOV + S.speed * 0.28 + (S.time < S.boostUntil ? 6 : 0);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();
}

function updateHUD(boosted) {
  elScore.textContent = S.score;
  elCount.biscuit.textContent = S.counts.biscuit;
  elCount.burger.textContent = S.counts.burger;
  elCount.coffee.textContent = S.counts.coffee;
  elCount.gas.textContent = S.counts.gas;
  elSpeed.innerHTML = `${Math.round(S.speed * MPH)} <span>MPH</span>`;
  const mi = Math.max(0, (DEST_Z - S.z) / 1609);
  elDist.textContent = `HARDEE'S — ${mi.toFixed(1)} MI`;
  elFuel.style.width = `${Math.max(0, S.fuel)}%`;
  elFuel.classList.toggle("low", S.fuel <= 20);
  elFuelLabel.textContent = S.fuel <= 20 ? "TANK ON E ⚠" : "TANK";
  elBoost.classList.toggle("hidden", !boosted);

  // Buddy truck gap meter
  const gp = $("gapPanel");
  const gap = rival.z - S.z;
  if (rival.arrived) {
    gp.textContent = "BUDDY IS ALREADY EATING";
    gp.className = "ahead";
  } else if (gap > 3) {
    gp.textContent = `BUDDY TRUCK +${Math.round(gap)}m`;
    gp.className = "behind";
  } else if (gap < -3) {
    gp.textContent = `YOU LEAD BY ${Math.round(-gap)}m`;
    gp.className = "ahead";
  } else {
    gp.textContent = "BUDDY TRUCK SIDE-BY-SIDE";
    gp.className = "";
  }
}

/* ================= resize ================= */
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// Test hooks for headless verification:
//   ?autostart=1        — begin the drive without a click
//   ?inspect=truck      — parked side view of the truck
//   ?inspect=horizon    — chase view aimed at the sun/horizon
if (params.has("autostart")) {
  setTimeout(() => { if (S.mode === "menu") startGame(); }, 600);
  setTimeout(() => {
    const p = new THREE.Vector3();
    truck.group.getWorldPosition(p);
    console.log("DIAG " + JSON.stringify({
      mode: S.mode, z: S.z.toFixed(1), speed: S.speed.toFixed(1),
      truck: p.toArray().map((v) => +v.toFixed(2)),
      cam: camera.position.toArray().map((v) => +v.toFixed(2)),
      visible: truck.group.visible,
      kids: truck.group.children.length,
      cars: traffic.cars.filter((c) => c.active).map((c) => [+c.x, Math.round(c.z), c.kind]),
    }));
  }, 4000);
}
if (params.has("inspect")) {
  startGame();
  S.mode = "paused";
  S.speed = 0;
  hud.classList.add("hidden");
  hideOverlay();
  const which = params.get("inspect");
  if (which === "curve") S.z = 900;
  if (which === "hardees") S.z = 3900;
  if (which === "rival") S.z = 200;
  if (which === "horizon") {
    camera.position.set(0, 4.6, S.z - 8.8);
    camera.lookAt(0, 40, S.z + 500);
  } else if (which === "chase") {
    camera.position.set(S.x * 0.55, 4.6 + S.speed * 0.012, S.z - 8.8);
    camera.lookAt(S.x * 0.7, 1.6, S.z + 14);
  } else if (which === "curve" || which === "hardees" || which === "rival") {
    camera.position.set(world.curveX(S.z), 4.6, S.z - 8.8);
    camera.lookAt(world.curveX(S.z + 14), which === "hardees" ? 3.5 : 1.6, S.z + 14);
  } else {
    camera.position.set(7.5, 2.4, S.z - 6.5);
    camera.lookAt(0, 1.1, S.z);
  }
  world.update(S.z, camera.position);
  if (which === "curve" || which === "hardees" || which === "rival") {
    truck.group.position.set(world.curveX(S.z), 0, S.z);
    traffic.update(0.016, S.z, world.curveX(S.z));
  }
  if (which === "rival") {
    rival.reset();
    rival.z = S.z + 18;
    rival.lane = -3;
    rival.group.position.set(world.curveX(rival.z) + rival.lane, 0, rival.z);
    pickups.biscuitRain(S.z);
    for (let i = 0; i < 8; i++) pickups.update(0.3, S.z, world.curveX(S.z));
  }
}

// Debug/inspection hook
window.__TURNPIKE__ = { S, world, traffic, pickups, audio, startGame };