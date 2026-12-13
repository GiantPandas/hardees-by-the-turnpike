// js/main.js — HARDEE'S BY THE TURNPIKE : neon highway driving game
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

import { World, ROAD_W } from "./world.js";
import { buildTruck } from "./vehicle.js";
import { Traffic } from "./traffic.js";
import { Pickups } from "./pickups.js";
import { BoostFX } from "./fx.js";
import { AudioEngine } from "./audio.js";
import { LyricHUD } from "./lyrics.js";
import {
  lbName, setLbName, lbEndpoint, setLbEndpoint, localTop, saveLocal,
  fetchRemote, submitRemote,
} from "./leaderboard.js";

/* ================= constants ================= */
const params = new URLSearchParams(location.search);
const DEST_Z = 9000;            // Hardee's is this many meters away (1.5× again)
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
const fx = new BoostFX(scene);
const audio = new AudioEngine();
const lyricHUD = new LyricHUD(DEST_Z);

lyricHUD.onSection = (sec) => {
  if (sec.toast) showToast(sec.toast);
  audio.chime();
  // Verse breaks drop biscuits from the sky
  if (sec.tag === "VERSE 2" || sec.tag === "BRIDGE" || sec.tag === "FINAL CHORUS") {
    setTimeout(() => {
      if (S.mode !== "playing") return;
      pickups.coffeeRain(S.z);
      audio.chime();
      showToast("☕ COFFEE RAIN — CHAIN THE CUPS", 2200);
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
  nearMisses: 0,
  topBonus: 0, // permanent top-speed raise from near misses (wiped on crash)
  boostStack: 0,
  boostGlow: 0,
  supersonic: false, // latched at 250 MPH, releases below 242 (hysteresis)
  fovKick: 0,
  rollKick: 0,
  finishT: 0,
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
  // drop focus from any input so driving keys work immediately
  const el = document.activeElement;
  if (el && el.blur) el.blur();
}

/* ================= input ================= */
const isTyping = () => {
  const el = document.activeElement;
  return !!(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA"));
};

window.addEventListener("keydown", (e) => {
  if (isTyping()) return; // let the name/URL boxes have their keys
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
  if (isTyping()) return;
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

// Gamepad — any standard mapping (Xbox / PlayStation / generic)
const pad = { steer: 0, gas: false, brake: false };
const padPrev = {};   // previous pressed-state per button, for edge detection
const padDead = 0.25; // analog stick deadzone
let padUnlocked = false; // has a gamepad press unlocked the AudioContext yet

window.addEventListener("gamepadconnected", () =>
  showToast("🎮 CONTROLLER READY", 1400));
window.addEventListener("gamepaddisconnected", () => {
  pad.steer = 0; pad.gas = false; pad.brake = false;
  showToast("🎮 CONTROLLER UNPLUGGED", 1200);
});

/** Poll once per frame: driving axes plus edge-triggered menu buttons. */
function pollGamepad() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  let gp = null;
  for (const g of list) if (g && g.connected) { gp = g; break; }
  if (!gp) {
    if (pad.steer !== 0 || pad.gas || pad.brake) {
      pad.steer = 0; pad.gas = false; pad.brake = false;
    }
    return;
  }

  // Chrome counts a firm gamepad press (button value >= 0.75) as a user
  // activation, same as a click — use the first one to unlock/resume audio
  // so the soundtrack can start without touching mouse or keyboard.
  if (!padUnlocked) {
    for (const b of gp.buttons) {
      if (b && b.pressed && b.value >= 0.75) {
        padUnlocked = true;
        audio.init(); // idempotent: creates the graph or resumes it
        break;
      }
    }
  }

  // Steering: left stick (analog, deadzone-corrected) plus D-pad
  const ax = gp.axes[0] || 0;
  let steer = 0;
  if (Math.abs(ax) > padDead) {
    steer = (ax - Math.sign(ax) * padDead) / (1 - padDead);
  }
  if (gp.buttons[14] && gp.buttons[14].pressed) steer = -1;
  if (gp.buttons[15] && gp.buttons[15].pressed) steer = 1;
  pad.steer = Math.max(-1, Math.min(1, steer));

  // Gas / brake: analog triggers, plus D-pad up / down
  const rt = gp.buttons[7] ? gp.buttons[7].value : 0;
  const lt = gp.buttons[6] ? gp.buttons[6].value : 0;
  pad.gas = rt > 0.15 || !!(gp.buttons[12] && gp.buttons[12].pressed);
  pad.brake = lt > 0.15 || !!(gp.buttons[13] && gp.buttons[13].pressed);

  // Edge-triggered buttons: act only on the press, not while held
  const edge = (i) => {
    const now = !!(gp.buttons[i] && gp.buttons[i].pressed);
    const was = !!padPrev[i];
    padPrev[i] = now;
    return now && !was;
  };
  if (edge(0)) { // A — confirm: start / resume / drive again
    if (S.mode === "menu" || S.mode === "win" || S.mode === "over") startGame();
    else if (S.mode === "paused") resumeGame();
  }
  if (edge(9)) { // Start — pause / resume
    if (S.mode === "playing") pauseGame();
    else if (S.mode === "paused") resumeGame();
  }
  if (edge(2)) { // X — mute
    audio.setMuted(!audio.muted);
    showToast(audio.muted ? "🔇 MUTED" : "🔊 SOUND ON", 900);
  }
  if (edge(3)) { // Y — switch remix
    const idx = audio.toggleTrack();
    if (idx >= 0) showToast(`🎶 REMIX ${idx + 1}`, 1200);
  }
}

// Start-screen volume slider
const volSlider = $("volSlider"), volVal = $("volVal");
volSlider.addEventListener("input", () => {
  audio.setVolume(volSlider.value / 100);
  volVal.textContent = `${volSlider.value}%`;
});

// Leaderboard: driver name, board rendering, online polling
const nameInput = $("driverName");
nameInput.value = lbName();
nameInput.addEventListener("change", () => {
  setLbName(nameInput.value.trim().slice(0, 12) || "DRIVER");
  refreshBoards();
});

const lbUrlInput = $("lbUrl");
lbUrlInput.value = lbEndpoint();
lbUrlInput.addEventListener("change", () => {
  setLbEndpoint(lbUrlInput.value.trim());
  refreshBoards();
});
for (const el of [nameInput, lbUrlInput]) {
  el.addEventListener("focus", () => {
    input.left = input.right = input.gas = input.brake = false;
    S.steer = 0;
  });
}

function fmtTime(t) {
  if (typeof t !== "number" || !isFinite(t)) return "—";
  if (t < 60) return `${t.toFixed(1)}s`;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(1)}`;
}

function renderBoards(list, chip, cls) {
  for (const ol of document.querySelectorAll(".boardList")) {
    ol.textContent = "";
    list.forEach((e, i) => {
      const li = document.createElement("li");
      const rk = document.createElement("span");
      rk.className = "rk";
      rk.textContent = i + 1;
      const nm = document.createElement("span");
      nm.className = "nm";
      nm.textContent = e.name || "DRIVER";
      const tm = document.createElement("span");
      tm.className = "tm";
      tm.textContent = fmtTime(e.time);
      const sc = document.createElement("span");
      sc.className = "sc";
      sc.textContent = e.score;
      li.append(rk, nm, tm, sc);
      ol.appendChild(li);
    });
  }
  for (const chipEl of document.querySelectorAll(".boardChip")) {
    chipEl.textContent = chip;
    chipEl.className = `boardChip ${cls}`;
  }
}

let boardSort = "score";
let lastBoard = [];
let lastChip = "LOCAL";
let lastCls = "local";

function sortBoard(list) {
  const l = list.slice();
  if (boardSort === "time") {
    // fastest lap first; entries without a time sink to the bottom
    l.sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9));
  } else {
    l.sort((a, b) => b.score - a.score);
  }
  return l.slice(0, 10);
}

async function refreshBoards() {
  let list = localTop();
  let chip = "LOCAL";
  let cls = "local";
  if (lbEndpoint()) {
    chip = "LIVE";
    cls = "live";
    try {
      const remote = await fetchRemote();
      if (remote && remote.length) list = remote;
    } catch {
      chip = "OFFLINE";
      cls = "offline";
    }
  }
  lastBoard = list;
  lastChip = chip;
  lastCls = cls;
  renderBoards(sortBoard(list), chip, cls);
}
refreshBoards();
setInterval(refreshBoards, 10000); // updates online while you sit on the menu

// Score / time leaderboard tabs
for (const tab of document.querySelectorAll(".boardTab")) {
  tab.addEventListener("click", () => {
    boardSort = tab.dataset.sort;
    for (const o of document.querySelectorAll(".boardTab")) {
      o.classList.toggle("active", o.dataset.sort === boardSort);
    }
    renderBoards(sortBoard(lastBoard), lastChip, lastCls);
  });
}

function recordRun() {
  const entry = {
    name: lbName(),
    score: S.score,
    time: +S.elapsed.toFixed(1),
    misses: S.nearMisses,
    date: Date.now(),
  };
  saveLocal(entry);
  submitRemote(entry).catch(() => {});
  refreshBoards();
  for (const n of document.querySelectorAll(".submitNote")) {
    n.textContent = lbEndpoint()
      ? "Score submitted to the online leaderboard."
      : "Saved locally — add ?lb=<worker url> to sync online (see server/README.md).";
  }
}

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
  S.supersonic = false;

  truck.group.position.set(0, 0, 0);
  truck.group.rotation.set(0, 0, 0);
  truck.group.visible = true;

  world.reset();
  traffic.reset(0);
  pickups.reset(0);
  S.nearMisses = 0;
  S.topBonus = 0;
  S.boostStack = 0;
  S.fovKick = 0;
  S.rollKick = 0;
  S.finishT = 0;
  S.boostGlow = 0;
  fx.reset();
  hideFinishBanner();
  lyricHUD.reset();

  hud.classList.remove("hidden");
  hideOverlay();
}

function showFinishBanner() {
  const b = $("finishBanner");
  b.textContent = "🏁 THE FINISH 🏁";
  b.classList.add("show");
}
function hideFinishBanner() {
  $("finishBanner").classList.remove("show");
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
  const stats = [
    `🍪 Biscuits: ${S.counts.biscuit} &nbsp; 🍔 Burgers: ${S.counts.burger} &nbsp; ☕ Coffee: ${S.counts.coffee} &nbsp; ⛽ Gas: ${S.counts.gas}`,
    `Score: <b style="color:#ffc400">${S.score}</b> &nbsp;·&nbsp; Time: ${S.elapsed.toFixed(1)}s &nbsp;·&nbsp; Tank left: ${Math.max(0, S.fuel).toFixed(0)}%`,
    `💨 Near misses: ${S.nearMisses}`,
  ];
  $("winStats").innerHTML = stats.join("<br/>");
  $("winLyrics").innerHTML =
    "“Some folks got landmarks. Some folks got signs.<br/>We got a Hardee's and a whole lotta highway miles.”";
  recordRun();
  setTimeout(() => showPanel("winPanel"), 900);
}

function loseGame() {
  S.mode = "over";
  $("loseStats").innerHTML =
    `Score: <b style="color:#ffc400">${S.score}</b> &nbsp;·&nbsp; Time: ${fmtTime(S.elapsed)} &nbsp;·&nbsp; Distance: ${(S.z / 1609).toFixed(2)} mi of ${ (DEST_Z / 1609).toFixed(1) } mi<br/>` +
    `🍪 ${S.counts.biscuit} &nbsp; 🍔 ${S.counts.burger} &nbsp; ☕ ${S.counts.coffee} &nbsp; ⛽ ${S.counts.gas}`;
  recordRun();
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
  pollGamepad();
  const dt = Math.min(clock.getDelta(), 0.05);

  if (S.mode === "playing") {
    stepSimulation(dt);
  } else if (S.mode === "menu") {
    // Slow orbit around the parked truck
    menuAngle += dt * 0.22;
    camera.position.set(Math.sin(menuAngle) * 10, 3.6, Math.cos(menuAngle) * 10);
    camera.lookAt(0, 1.2, 0);
    world.update(0, camera.position, dt);
  } else if (S.mode === "finish") {
    stepFinish(dt);
  } else if (S.mode === "win") {
    // Parked at the lot; hold the cinematic camera behind the panel
    fx.update(dt, truck.group.position, truck.group.rotation.y, S.speed, 0, camera);
    world.update(S.z, camera.position, dt);
  } else if (S.mode === "over") {
    // Coast to a stop behind the overlay
    S.speed = Math.max(0, S.speed - 18 * dt);
    S.z += S.speed * dt;
    truck.group.position.set(world.curveX(S.z) + S.x, 0, S.z);
    fx.update(dt, truck.group.position, truck.group.rotation.y, S.speed, 0, camera);
    followCamera(dt);
    world.update(S.z, camera.position, dt);
  }

  composer.render();
});

function stepSimulation(dt) {
  S.time += dt;
  S.elapsed += dt;

  const boosted = S.time < S.boostUntil;
  if (!boosted && S.boostStack) S.boostStack = 0;
  const outOfFuel = S.fuel <= 0;

  // Throttle / speed (keyboard/touch flags OR gamepad, merged)
  const gasOn = input.gas || pad.gas;
  const brakeOn = input.brake || pad.brake;
  S.throttle = gasOn && !outOfFuel ? 1 : 0;
  // Coffee stacks raise the ceiling while boosted; near-miss bonus is permanent
  const maxSpeed = (boosted ? 80 + 8 * (S.boostStack - 1) : 60) + S.topBonus;
  if (outOfFuel) {
    S.speed = Math.max(0, S.speed - 9 * dt);
  } else if (brakeOn) {
    S.speed = Math.max(8, S.speed - 30 * dt);
  } else if (gasOn || (boosted && S.speed < maxSpeed)) {
    // Boost pulls you up to speed even without the throttle held;
    // surplus above the ceiling (from surges) bleeds off gently
    if (S.speed > maxSpeed) {
      S.speed = Math.max(maxSpeed, S.speed - 6 * dt);
    } else {
      S.speed = Math.min(maxSpeed, S.speed + (boosted ? 20 : 15) * dt);
    }
  } else if (S.speed < 26) {
    S.speed += 7 * dt; // auto-cruise
  } else {
    S.speed = Math.max(26, S.speed - 3 * dt);
  }

  // Supersonic breach at 250 MPH: boom crack + toast (fx draws the bow wave)
  const mphNow = S.speed * MPH;
  if (!S.supersonic && mphNow >= 250) {
    S.supersonic = true;
    audio.sonicBoom();
    showToast("🔥 SUPERSONIC — WELCOME TO MACH 1", 1800);
  } else if (S.supersonic && mphNow < 242) {
    S.supersonic = false;
  }

  // Steering — screen-space: the chase cam looks down +Z, so screen-right is world -X
  const steerInput = THREE.MathUtils.clamp(
    (input.right ? 1 : 0) + (input.left ? -1 : 0) + pad.steer, -1, 1);
  S.steer += (steerInput - S.steer) * Math.min(1, dt * 9);
  S.x -= S.steer * (9 + S.speed * 0.14) * dt;
  S.x = THREE.MathUtils.clamp(S.x, -6.9, 6.9);
  S.z += S.speed * dt;
  const wx = world.curveX(S.z) + S.x;

  // Truck pose: ride the road tangent, lean into curves, bank into steering
  const tg = truck.group;
  const th = world.curveTheta(S.z);
  S.rollKick *= Math.exp(-6 * dt);
  tg.position.set(wx, 0, S.z);
  tg.rotation.z = S.steer * 0.1 - th * 0.4 + S.rollKick;
  tg.rotation.y = th - S.steer * 0.055;
  const targetPitch = brakeOn ? 0.03 : S.throttle ? -0.018 : 0;
  tg.rotation.x += (targetPitch - tg.rotation.x) * Math.min(1, dt * 6);

  for (const w of truck.wheels) w.rotation.x += (S.speed / 0.46) * dt;
  truck.tailMat.emissiveIntensity = brakeOn ? 3.2 : 1.1;
  tg.visible = S.time < S.invulnUntil ? Math.floor(S.time * 14) % 2 === 0 : true;

  // Boost VFX: speed lines + fire trail + hotter underglow
  const hot = S.time < S.boostUntil;
  S.boostGlow = hot ? 1 : Math.min(1, Math.max(0, (S.speed - 55) / 25));
  fx.update(dt, tg.position, tg.rotation.y, S.speed, S.boostGlow, camera);
  truck.underLight.intensity = hot ? 9 : 4;
  truck.glowStrip.material.opacity = hot ? 0.35 : 0.16;

  // Fuel
  if (!outOfFuel) {
    // Faster driving burns more tank
    S.fuel -= (0.45 + S.throttle * 0.62 + (boosted ? 0.5 : 0)) *
      (0.85 + S.speed * 0.008) * dt;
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

  // Traffic + collisions + near misses
  const res = traffic.update(dt, S.z, wx);
  if (res.crashed && S.time > S.invulnUntil) {
    S.speed *= 0.35;
    S.shake = 1;
    S.invulnUntil = S.time + 1.6;
    S.topBonus = 0; // a bump resets top speed to default
    audio.crash();
    showToast("💥 WOAH — EASY ON THE BUMPER", 1400);
  }
  if (res.near.length > 0) {
    for (const car of res.near) {
      S.nearMisses++;
      S.score += 25;
      // Lean away from the bumper you just squeezed past (no position shunt)
      const dir = wx > car.x ? 1 : -1;
      S.rollKick = dir * 0.1;
    }
    // Additive and permanent: the ceiling stays raised until you crash
    S.topBonus += 4 * res.near.length;
    S.speed += 4 * res.near.length;
    S.fovKick = 9;
    S.shake = Math.max(S.shake, 0.2);
    audio.whoosh();
    popNearPanel();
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
      // Chained cups stack BOOST SPEED, uncapped
      const chained = S.time < S.boostUntil;
      S.boostStack = chained ? S.boostStack + 1 : 1;
      S.boostUntil = S.time + 3.5;
      elBoost.classList.remove("hidden");
      audio.boostSfx();
      if (!chained) showToast("☕ COFFEE KEEPING YOU BREATHING", 1600);
    }
    if (kind === "gas") {
      S.score += 50;
      S.fuel = Math.min(100, S.fuel + 32);
      showToast("⛽ TANK UP", 1200);
    }
    audio.pickup(kind);
  }

  // Shake decay
  S.shake *= Math.exp(-5.5 * dt);

  // World + camera + lyrics + HUD
  followCamera(dt);
  world.update(S.z, camera.position, dt);
  lyricHUD.update(dt, S.z);
  updateHUD(boosted);

  // Audio
  audio.updateEngine(S.speed, S.throttle, true);

  // Finish condition → cinematic sequence
  if (S.z >= DEST_Z) {
    S.mode = "finish";
    S.finishT = 0;
    world.finishFlash();
    world.confettiBurst(wx, S.z);
    audio.fanfare();
    audio.horn();
    showFinishBanner();
  }
}

/* The finish-line cinematic: glide into the lot, park nose-in,
   camera orbits low while the confetti settles, then results. */
function stepFinish(dt) {
  S.finishT += dt;
  const t = S.finishT;

  // Scripted glide into the Hardee's lot
  const tx = -(ROAD_W / 2 + 11) - world.curveX(S.z);
  S.x += (tx - S.x) * Math.min(1, dt * 2.2);
  S.speed = Math.max(0, S.speed - 30 * dt);
  S.z = Math.min(S.z + S.speed * dt, DEST_Z + 4);
  const tg = truck.group;
  tg.position.set(world.curveX(S.z) + S.x, 0, S.z);
  tg.rotation.y += (-Math.PI / 2 - tg.rotation.y) * Math.min(1, dt * 2);
  tg.rotation.z *= Math.exp(-4 * dt);
  tg.rotation.x *= Math.exp(-4 * dt);

  // Low cinematic orbit: start behind the truck, arc slowly to behind-right,
  // so the gate and Hardee's stay in frame the whole time
  const ang = Math.PI - 0.7 + t * 0.35;
  const rad = Math.max(6.5, 9.5 - t * 1.1);
  camera.position.set(
    tg.position.x + Math.sin(ang) * rad,
    2.0 + t * 0.5,
    tg.position.z + Math.cos(ang) * rad
  );
  camera.lookAt(tg.position.x, 1.5, tg.position.z);
  camera.fov += (50 - camera.fov) * Math.min(1, dt * 2);
  camera.updateProjectionMatrix();

  world.update(S.z, camera.position, dt);
  traffic.update(dt, S.z, tg.position.x); // keep the highway alive
  fx.update(dt, tg.position, tg.rotation.y, S.speed, S.time < S.boostUntil ? 1 : 0, camera);
  lyricHUD.update(dt, S.z);
  audio.updateEngine(Math.max(0, S.speed - 6), 0, t < 2.2);

  if (t > 3.4) {
    S.speed = 0;
    hideFinishBanner();
    winGame();
  }
}

function followCamera(dt) {
  // Feed-forward lead cancels the lerp lag so the truck keeps its distance
  // at any speed (pure lerp trails by speed/gain, which read as "pulling away")
  const camTarget = new THREE.Vector3(
    world.curveX(S.z) + S.x * 0.55,
    4.6 + S.speed * 0.012,
    S.z - 8.2 + S.speed / 8
  );
  camera.position.lerp(camTarget, Math.min(1, dt * 8));
  if (S.shake > 0.01) {
    camera.position.x += (Math.random() - 0.5) * S.shake * 0.5;
    camera.position.y += (Math.random() - 0.5) * S.shake * 0.4;
  }
  camera.lookAt(world.curveX(S.z + 14) + S.x * 0.7, 1.6, S.z + 14);
  const targetFov = BASE_FOV + Math.min(S.speed, 140) * 0.18 +
    (S.time < S.boostUntil ? 5 : 0) + S.fovKick;
  S.fovKick *= Math.exp(-4 * dt);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();
}

function updateHUD(boosted) {
  elScore.textContent = S.score;
  elCount.biscuit.textContent = S.counts.biscuit;
  elCount.burger.textContent = S.counts.burger;
  elCount.coffee.textContent = S.counts.coffee;
  elCount.gas.textContent = S.counts.gas;
  elSpeed.innerHTML = `${Math.round(S.speed * MPH)} <span>MPH</span>` +
    (S.supersonic ? ' <span class="mach">MACH&nbsp;1+</span>' : "");
  elSpeed.classList.toggle("sonic", S.supersonic);
  const mi = Math.max(0, (DEST_Z - S.z) / 1609);
  elDist.textContent = `HARDEE'S — ${mi.toFixed(1)} MI`;
  elFuel.style.width = `${Math.max(0, S.fuel)}%`;
  elFuel.classList.toggle("low", S.fuel <= 20);
  elFuelLabel.textContent = S.fuel <= 20 ? "TANK ON E ⚠" : "TANK";
  elBoost.classList.toggle("hidden", !boosted);
  $("boostVignette").style.opacity = S.boostGlow * 0.9;
  if (boosted && S.boostStack > 1) {
    elBoost.textContent = `☕ CAFFEINE BOOST ×${S.boostStack}`;
  } else {
    elBoost.textContent = "☕ CAFFEINE BOOST";
  }

  // Near-miss counter + permanent top-speed bonus
  $("nearPanel").textContent =
    S.nearMisses > 0
      ? `NEAR MISS ×${S.nearMisses}` +
        (S.topBonus > 0 ? ` · TOP +${S.topBonus}` : "")
      : "NEAR MISS — SQUEEZE THE TRAFFIC";
}

function popNearPanel() {
  const np = $("nearPanel");
  np.classList.remove("pop");
  void np.offsetWidth; // restart the CSS animation
  np.classList.add("pop");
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
  if (which === "hardees") S.z = 8900;
  if (which === "boost") {
    S.z = 2000;
    S.speed = 95;
    S.boostStack = 2;
    S.boostUntil = S.time + 30;
    for (let i = 0; i < 40; i++) stepSimulation(0.016);
    camera.position.set(world.curveX(S.z) + S.x * 0.55, 4.8, S.z - 9);
    camera.lookAt(world.curveX(S.z + 14), 1.6, S.z + 14);
  } else if (which === "sonic") {
    // Supersonic bow wave: ~313 MPH, HUD up, fx stepped so rings bloom out
    S.z = 3000;
    S.speed = 140;
    S.supersonic = true;
    const p = new THREE.Vector3(world.curveX(S.z), 0, S.z);
    for (let i = 0; i < 30; i++) fx.update(0.05, p, world.curveTheta(S.z), 140, 1, camera);
    camera.position.set(world.curveX(S.z) + S.x * 0.55, 4.8, S.z - 9);
    camera.lookAt(world.curveX(S.z + 14), 1.6, S.z + 14);
    hud.classList.remove("hidden");
  } else if (which === "finish") {
    S.z = DEST_Z - 45;
    S.speed = 60;
    S.mode = "finish";
    S.finishT = 0.2;
    hud.classList.remove("hidden");
    world.finishFlash();
    world.confettiBurst(world.curveX(S.z), S.z);
    showFinishBanner();
  } else if (which === "horizon") {
    camera.position.set(0, 4.6, S.z - 8.8);
    camera.lookAt(0, 40, S.z + 500);
  } else if (which === "chase") {
    camera.position.set(S.x * 0.55, 4.6 + S.speed * 0.012, S.z - 8.8);
    camera.lookAt(S.x * 0.7, 1.6, S.z + 14);
  } else if (which === "curve" || which === "hardees") {
    camera.position.set(world.curveX(S.z), 4.6, S.z - 8.8);
    camera.lookAt(world.curveX(S.z + 14), which === "hardees" ? 3.5 : 1.6, S.z + 14);
  } else {
    camera.position.set(7.5, 2.4, S.z - 6.5);
    camera.lookAt(0, 1.1, S.z);
  }
  world.update(S.z, camera.position);
  if (which === "curve" || which === "hardees") {
    truck.group.position.set(world.curveX(S.z), 0, S.z);
    traffic.update(0.016, S.z, world.curveX(S.z));
  }
}

// Debug/inspection hook
window.__TURNPIKE__ = { S, world, traffic, pickups, audio, startGame };