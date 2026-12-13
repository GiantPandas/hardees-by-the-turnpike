# HARDEE'S BY THE TURNPIKE — draum port

A port of the original three.js page (`../index.html`, `../js/`) into **draum**,
the AI-first game engine on three.js. Same game, same songs, same neon — but
now every run is deterministic, playtested headless, and replayable.

## Play / develop it

```
draum check                 # every file, every shader, a 2 s run: ends "ok"
draum run --seconds 12 --press click:#startBtn@0.2 --hold gas@0.5 \
        --trace Turnpike.S.z,Turnpike.S.speed,Turnpike.S.fuel
draum see --at 4,9 --press click:#startBtn@0.2 --hold gas@0.5
draum playtest              # 8 behavioral tests, each in a fresh page
draum dev                   # the studio at http://127.0.0.1:3090 — play it live
draum build                 # static folder in dist/, serves from any web server
```

The engine itself lives beside this folder at `../../draum` (with its skap
dependency at `../../threeforge`); run `draum` from there or `npm link` it.

## What changed from the original page

| Original | Here |
|---|---|
| `js/main.js` renderer, scene, resize, `animate()` loop | deleted — the engine owns them; the loop body is `process(dt)` in `scripts/turnpike.js` |
| CDN import map for three@0.160 | `import … from 'three'` / `'three/addons/…'`, served by the engine |
| `UnrealBloomPass` | `shaders/bloom.shader.js`, a `ScreenEffect` screen pass (strength/threshold/radius params, tunable live in the studio) |
| `scene.fog` in code | `WorldEnvironment` fog in `scenes/main.scene.js` |
| `index.html` + `css/style.css` | `ui.html`, styles scoped under `#tp` so they cannot leak into the studio |
| gamepad polling | kept, marked `habit-ok: gamepad` (headless runs record keys/pointer instead) |
| online leaderboard by default | kept in a real browser; headless runs (`navigator.webdriver`) skip the remote board so runs stay repeatable and warning-free |
| `?autostart` / `?inspect` test hooks | replaced by playtests and `draum run/see` with scripted input |

Everything else — `world.js`, `traffic.js`, `pickups.js`, `fx.js`, `lyrics.js`,
`audio.js`, `leaderboard.js` — rode over nearly verbatim; they take the script's
node as their scene parent. The truck is a skap asset (`assets/truck.asset.js`,
params `paint`/`trim`/`underglow`, a looping `drive` clip) on an
`AnimatableBody3D` (`scripts/truck.js`); pickups and traffic cars are scene
nodes — `Area3D` triggers on the truck's layer, parked below the world until
spawned, collected/crashed by engine signals.

## Determinism

Same seed + same input = same run, tick for tick (`draum check` prints
`repeatable: yes`). A run writes a trace + recording to `.draum/traces/`;
`draum run --replay <file>` reproduces it exactly, and a studio note's recording
replays the run up to the moment a person pinned it. That is what makes a
submitted leaderboard entry verifiable later: seed + recording replay the run.

## Known gaps / next ideas

- Bloom is a single-pass bright-blur approximation, not UnrealBloom's mip chain;
  tune `params` in the studio or `shaders/bloom.params.json`.
- The truck asset has one clip (`drive`, wheel spin); steering, suspension or
  a brake-dive clip would be next.
- Area3D colliders trail their node by one tick, so a fast car's crash box
  lags it by up to ~0.6 m — harmless for this game's windows, worth knowing
  if hitboxes ever need to be exact (see AGENT_FRUSTRATIONS 2026-12-12).
- Multiplayer and 2D are not in draum v1; the leaderboard worker stays external.
