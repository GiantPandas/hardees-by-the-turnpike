# HARDEE'S BY THE TURNPIKE 🍔🛣️

A playable 3D neon-highway driving game built with **three.js**, based entirely on the
lyrics in [`HardeesByTheTurnpikeLyrics.txt`](HardeesByTheTurnpikeLyrics.txt).
Everything — visuals and sound effects — is generated procedurally in the
browser; the soundtrack is the two remix songs included in this repo.

## Play it

**▶ Live on GitHub Pages:** <https://giantpandas.github.io/hardees-by-the-turnpike/>

Click **START ENGINE** (that click also unlocks the audio).

## Run it locally

Any static server works (needed for ES modules):

```bash
python -m http.server 8000
# then open http://localhost:8000
```

or `npx serve`, or the VS Code Live Server extension. Click **START ENGINE**
(the click also unlocks the WebAudio soundtrack).

## The ride

- **Steer** ◀ ▶ or A/D · **Gas** ▲/W · **Brake** ▼/S · **Pause** P/Esc · **Mute** M · **Remix** N
- Touch buttons appear automatically on coarse-pointer devices.
- The tank starts **on E** — grab ⛽ gas cans or the engine dies on the shoulder.
- 🍪 biscuits +100 · 🍔 burgers +150 · ☕ coffee +200 and a caffeine boost —
  chain cups to stack top speed (+8 m/s each, uncapped), far past cruise
- ☕ **Coffee rain** — at each verse break coffee cups fall from the sky
  across the highway: chain them for a breakneck stretch
- 💨 **Near misses** — squeeze past a truck with a meter to spare and you
  carry momentum through the gap: speed surge, FOV punch, a lean away from
  the bumper, a whoosh and +25. Each miss **permanently raises your top
  speed** (+4 m/s) for the rest of the run — until you crash and drop back
  to default
- Weave through traffic; bumps cost speed (and pride).
- The song drives the journey: each section of the lyrics unlocks at a mileage
  milestone (Intro → Verse 1 → Chorus → Verse 2 → Bridge → Final Chorus → Outro),
  shown in the lyric panel and on the roadside neon signs.
- At 5.6 miles the exit appears… and **Hardee's is between here and Cleveland.**
- 🏁 **The finish** — a checkered gate with light pillars marks the line;
  crossing it fires confetti, a fanfare and a big banner, then a cinematic
  orbit while the truck parks nose-in at the Hardee's lot — then the results

## Leaderboard

Top-10 runs (name-tagged) show on the start and results screens. Without any
backend it's saved locally in your browser. For a **shared online board**, the
repo includes a free single-file Cloudflare Worker + KV store in `server/` —
deploy it (two commands, see `server/README.md`), then open the game once with
`?lb=<worker url>`; the board chip flips to **LIVE** and polls every 10s.
Any backend implementing `GET /` (ranked JSON list) and `POST /` (entry) works
too.

## Scene features

- **Winding curved highway** — the ribbon road bends with sine-wave curvature, the
  truck leans into the turns, and traffic/pickups/signs all follow the centerline
- Synthwave sky shader, striped retro sun, stars, wide mountain silhouettes
- Distant **Cleveland skyline** with lit windows + rotating wind farm on the horizon
- Glowing grid ground, neon-edged 4-lane highway, neon **arch gates**, palm & light-pole fields
- Overhead gantries + roadside billboards quoting the lyrics (regenerated as you drive)
- Detailed pickup truck: chrome bumpers, roll bar, exhaust stack, spot headlights,
  brake lights, spinning neon-hub wheels, magenta underglow
- UnrealBloom post-processing for all the neon
- **Your two .ogg remixes are the soundtrack**: Remix 1 opens the drive and
  crossfades into Remix 2 when the Chorus milestone hits (press **N** to flip
  remixes anytime). Procedural engine roar, pickup blips, crash noise, horns
  and chimes play on top.

## Layout

```
index.html            page, HUD, overlays
css/style.css         neon UI styling
js/main.js            game loop, physics, camera, HUD, state
js/world.js           sky/sun/grid/road/signs/Hardee's destination
js/vehicle.js         player truck model
js/traffic.js         pooled traffic + collisions
js/pickups.js         biscuits/burgers/coffee/gas + particle bursts
js/audio.js           WebAudio music + SFX engine
js/lyrics.js          song timeline synced to distance
```

Test hooks (headless/dev): `?autostart=1`, `?inspect=truck|chase|horizon`, `?nobloom=1`.