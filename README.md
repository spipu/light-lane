# Light Lane

An endless neon lane runner in the browser, by Spipu: run as far as you can on a track that never ends, change lane,
jump and slide to dodge the obstacles, the vehicles and the Sentinel's shots, pick up coins and power-ups. Installable
as a PWA, playable offline, with the keyboard, a gamepad or touch swipes. The 10 best scores, the coins gathered across
the runs and the run under way (Continue, after the app was left or closed) are kept on the device.

**Play it: [light-lane.spipu.net](https://light-lane.spipu.net/)**

![The main menu](doc/menu.jpg)

Built on the Spipu3D engine and the PWA core of [3d-engine](https://github.com/spipu/3d-engine), copied as they are.

## Gameplay

<p align="center">
  <img src="doc/run.jpg" alt="A run: a gate, a hurdle and a motorbike leaving its light trail" width="32%">
  <img src="doc/power-up.jpg" alt="The magnet on: its green ring under the runner and its gauge" width="32%">
  <img src="doc/sentinel.jpg" alt="The Sentinel and a high sweep to slide under" width="32%">
</p>

- **Run** — the track never ends and gets faster and harder, tier after tier; a run lasts until the runner dies.
- **Moves** — left and right change lane, up jumps, down slides (in the air: drops at once); on a touch screen, swipe in
  the same directions; keyboard and gamepad too. Escape, Start or the pause button pauses the run.
- **Colours** — cyan helps, amber warns, orange trips, red is fatal.
- **Obstacles** — jump the hurdles, slide under the gates, change lane in front of the blocks, jump over the gaps; outer
  lanes that turn red end in the void.
- **Hits** — head-on ends the run; from the side the runner stumbles, and a second stumble within 5 seconds ends it.
- **Motorbikes** — they come down the lanes, some switching lane; further on they leave a deadly light trail.
- **The Sentinel** — a flying arch that passes now and then and attacks: a red strike on the runner's lane (change
  lane), or an orange sweep across the lanes (jump a low one, slide under a high one); more attacks the further you go.
- **Coins and power-ups** — coins add to the score and to a total kept across the runs; power-ups last a few seconds
  and stack: double score (coins count twice), magnet, shield (one hit taken), jump boots, flight.
- **Scores** — one point per metre, five per coin; the 10 best runs are kept, and a gallery unlocks what the runs have
  passed.
- **Continue** — a run paused, or left when the app is closed, is kept: the main menu offers to take it up again where
  it stopped, after a 3, 2, 1.

## Test locally

```bash
python3 -m http.server 8087 --directory website
```

Then open `http://localhost:8087/`.

## Checks

Run from the repository root, in Node, without a browser:

```bash
node bench/run.js                  # every suite
node bench/run.js --suite runner   # one suite
```

- `bonus` — each power-up picked up and played out: double score, magnet, shield (what it takes, what it does not),
  jump boots, flight (its height, collisions off high up); a flight laid where it can be flown, its landing clear.
- `collision` — whole runs on written rows: each obstacle passed, each death (front, top, stumbles, gap), the hurdle's
  jump window at the lowest and the highest speeds.
- `commands` — the gamepad stick and buttons turned into orders (direction, thresholds, edges).
- `enemies` — the prowlers and stalkers: their meeting, head-on, from the side, jumped over, the stalker's move.
- `gallery` — the gallery's items unlocked by a run, kept and cleared.
- `generation` — the speed curve, and the track of every tier: sections of 3 and 5 lanes, lanes that end after a
  warning, no repeated pattern, every row passable, coins and bonuses where they may be, pattern frequencies as drawn,
  the enemies' reserved lanes, the stretches bridled for the Sentinel and the plain track between them, the flights'
  places, the first encounters.
- `models` — the runner's model, the enemies and the Sentinel within their triangle budgets.
- `queue` — an order that cannot run waits 0.20 s, the latest replaces the older.
- `robot` — a robot plays the real game with a human's latency on every tier: no death
  (`LIGHT_LANE_ROBOT_METERS=30000` for the full campaign).
- `runner` — jump, slide, lane change, fall.
- `runSave` — the run kept for Continue: kept, read at load, cleared, another format dropped (fake database and memory).
- `save` — a run saved then read back into another simulation plays on the same (tiers 2, 7, 21, a flight, the
  Sentinel, the shield, the magnet, a jump, a slide); every field saved; another format refused.
- `scores` — the 10 best scores, ranks, ties, surplus, old records (fake database and memory).
- `seed` — two runs with the same seed give the same track.
- `sentinel` — the Sentinel's strike and sweeps: what each does, how each is dodged; one more attack every 10 000 m.
- `static` — every file served is declared in `js/libBootstrap.json`, every declared file exists once, each class
  after the class it extends; every translation in the 4 languages.
- `testMode` — the `?test=` options, on the local host only.
- `wallet` — the coins kept across the runs: added up, read at load, written in order (fake database and memory).

## Tree

```
bench/                 Checks run in Node (bench/run.js and its suites)
doc/                   Screenshots shown in this README
website/               The application, served as it is
├── assets/lightLane/  Models and textures of the game
├── css/               Shell, menu structure of the PWA core, the game's theme (lightLane.css)
├── icon/              Icon set
├── js/engine/         Spipu3D 3D engine (copy of 3d-engine)
├── js/webapp/         PWA core: bootstrap, storage, settings, translations, inputs, menus (copy of 3d-engine)
├── js/lightLane/      The game: menus, settings, scores, controls, run
└── lib/oswald/        Oswald font (SIL Open Font License)
```

## Licence

See `LICENSE.md`. Font: Oswald, SIL Open Font License.
