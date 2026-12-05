# Light Lane

An endless neon lane runner in the browser, by Spipu: run as far as you can on a track that never ends, change lane,
jump and slide to dodge the obstacles, the vehicles and the Sentinel's shots, pick up coins and power-ups. Installable
as a PWA, playable offline, with the keyboard, a gamepad or touch swipes. The 10 best scores are kept on the device.

Built on the Spipu3D engine and the PWA core of [3d-engine](https://github.com/spipu/3d-engine), copied as they are.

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
- `generation` — the speed curve, and the track of every tier: sections of 3 and 5 lanes, lanes that end after a
  warning, no repeated pattern, every row passable, coins and bonuses where they may be, pattern frequencies as drawn,
  the enemies' reserved lanes, the stretches bridled for the Sentinel and the plain track between them, the flights'
  places, the first encounters.
- `gallery` — the gallery's items unlocked by a run, kept and cleared.
- `models` — the runner's model, the enemies and the Sentinel within their triangle budgets.
- `queue` — an order that cannot run waits 0.20 s, the latest replaces the older.
- `runner` — jump, slide, lane change, fall.
- `runSave` — the run kept for Continue: kept, read at load, cleared, another format dropped (fake database and memory).
- `robot` — a robot plays the real game with a human's latency on every tier: no death
  (`LIGHT_LANE_ROBOT_METERS=30000` for the full campaign).
- `save` — a run saved then read back into another simulation plays on the same (tiers 2, 7, 21, a flight, the
  Sentinel, the shield, the magnet, a jump, a slide); every field saved; another format refused.
- `seed` — two runs with the same seed give the same track.
- `sentinel` — the Sentinel's strike and sweeps: what each does, how each is dodged; one more attack every 10 000 m.
- `scores` — the 10 best scores, ranks, ties, surplus, old records (fake database and memory).
- `static` — every file served is declared in `js/libBootstrap.json`, every declared file exists once, each class
  after the class it extends; every translation in the 4 languages.
- `testMode` — the `?test=` options, on the local host only.

## Tree

```
bench/                 Checks run in Node (bench/run.js and its suites)
website/               The application, served as it is
├── assets/lightLane/  Models and textures of the game
├── css/               Shell, menu structure of the PWA core, the game's theme (lightLane.css)
├── icon/              Icon set (built by .source/icon/buildIcons.py)
├── js/engine/         Spipu3D 3D engine (copy of 3d-engine)
├── js/webapp/         PWA core: bootstrap, storage, settings, translations, inputs, menus (copy of 3d-engine)
├── js/lightLane/      The game: menus, settings, scores, controls, run
└── lib/oswald/        Oswald font (SIL Open Font License)
```

## Sources

`.source/` (kept out of git, on the author's machine) holds everything the generated files come from — the runner's
captures and builder, the background picture, the fog frames, the icons' script, the downloaded packs — with the
commands that rebuild them byte for byte (`.source/README.md`).

## Licence

See `LICENSE.md`. Font: Oswald, SIL Open Font License.
