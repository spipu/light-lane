# Light Lane

An endless neon lane runner in the browser, by Spipu: run as far as you can on a track that never ends, change lane, jump and slide to dodge the obstacles, the vehicles and the Sentinel's shots, pick up coins and power-ups. Installable as a PWA, playable offline, with the keyboard, a gamepad or touch swipes. The 10 best scores, the coins gathered across the runs and the run under way (Continue, after the app was left or closed) are kept on the device.

**Play it: [light-lane.spipu.net](https://light-lane.spipu.net/)**

![The main menu](doc/screenshot-menu.jpg)

Built on the Spipu3D engine and the PWA core of [3d-engine](https://github.com/spipu/3d-engine), copied as they are.

## Description

- **Run** — the track never ends and gets faster and harder, tier after tier; a run lasts until the runner dies.
- **Moves** — left and right change lane, up jumps, down slides (in the air: drops at once); on a touch screen, swipe in the same directions; keyboard and gamepad too. Escape, Options (button 9) on the gamepad or the pause button pauses the run.
- **Colours** — cyan helps, amber warns, orange trips, red is fatal.
- **Obstacles** — jump the hurdles, slide under the gates, change lane in front of the blocks, jump over the gaps; outer lanes that turn red end in the void.
- **Hits** — head-on ends the run; from the side the runner stumbles, and a second stumble within 5 seconds ends it.
- **Motorbikes** — they come down the lanes, some switching lane; further on they leave a deadly light trail.

![A run: a motorbike leaving its light trail, a hurdle and a gate](doc/screenshot-run.jpg)

- **The Sentinel** — a flying arch that passes now and then and attacks: a red strike on the runner's lane (change lane), or an orange sweep across the lanes (jump a low one, slide under a high one); more attacks the further you go.

![The Sentinel and a high sweep to slide under](doc/screenshot-sentinel.jpg)

- **Coins and power-ups** — coins add to the score and to a total kept across the runs; power-ups last a few seconds and stack: double score (coins count twice), magnet, shield (one hit taken), jump boots, flight.

![The magnet on: its green ring under the runner and its gauge](doc/screenshot-power-up.jpg)

- **Scores** — one point per metre, five per coin; the 10 best runs are kept, and a gallery unlocks what the runs have passed.
- **Continue** — a run paused, or left when the app is closed, is kept: the main menu offers to take it up again where it stopped, after a 3, 2, 1.

## How to install

Worth doing on mobile, where the browser bars otherwise eat the screen. There is no in-app install button: the browser's own menu does it.

- **iOS / iPadOS** — use **Safari** (the option is unreliable in the other iOS browsers): tap the *Share* button, scroll down the sheet, *Add to Home Screen*, then *Add*. Launch it from the new icon. iOS ignores the landscape request, so turn the device to landscape yourself.
- **Android** — use **Chrome** (Edge and Samsung Internet work too): accept the install banner if it appears, otherwise *⋮* → *Install app* (older versions say *Add to Home screen*), then *Install*. It comes up in landscape on its own.
- **Desktop** — Chrome and Edge: the install icon in the address bar, or *⋮* → *Install*. Firefox has no PWA install; just play in the tab.

## Controls

Keyboard defaults below are **physical key positions** and every one of them can be remapped in the Controls options, one key per action — except `ESC`, the fixed pause key. The gamepad defaults below fit a PlayStation 5 pad; its buttons (pause included) and its two stick axes can be remapped the same way.

| Keyboard | Gamepad | Action |
|---|---|---|
| Left / Right arrows | Left stick or D-pad left / right | Change lane |
| Up arrow | Left stick or D-pad up, Cross (button 0) | Jump |
| Down arrow | Left stick or D-pad down, Circle (button 1) | Slide (in the air: drop at once) |
| ESC | Options (button 9) | Pause (`ESC` not remappable) |

On a touch screen: swipe left, right, up or down for the same moves, and the pause button in the top left corner.

The gamepad is only visible to the page after a button has been pressed on it (browser privacy rule). The device is chosen automatically — the gamepad once detected, the touch controls on a touch-only device, otherwise the keyboard — and the **Device** line of the Controls options can force one of the devices available.

## Run it locally

A modern browser (Chrome, Firefox, Edge) and any static HTTP server (Apache, Nginx, `python3 -m http.server`) — no build step, nothing server side:

```bash
python3 -m http.server 8087 --directory website
```

Then open `http://localhost:8087`.

## Checks

Run from the repository root, in Node, without a browser:

```bash
node bench/run.js                  # every suite
node bench/run.js --suite runner   # one suite
```

- `bonus` — each power-up picked up and played out: double score, magnet, shield (what it takes, what it does not), jump boots, flight (its height, collisions off high up); a flight laid where it can be flown, its landing clear.
- `collision` — whole runs on written rows: each obstacle passed, each death (front, top, stumbles, gap), the hurdle's jump window at the lowest and the highest speeds.
- `commands` — the gamepad stick and buttons turned into orders (direction, thresholds, edges).
- `enemies` — the prowlers and stalkers: their meeting, head-on, from the side, jumped over, the stalker's move.
- `gallery` — the gallery's items unlocked by a run, kept and cleared.
- `generation` — the speed curve, and the track of every tier: sections of 3 and 5 lanes, lanes that end after a warning, no repeated pattern, every row passable, coins and bonuses where they may be, pattern frequencies as drawn, the enemies' reserved lanes, the stretches bridled for the Sentinel and the plain track between them, the flights' places, the first encounters.
- `models` — the runner's model, the enemies and the Sentinel within their triangle budgets.
- `queue` — an order that cannot run waits 0.20 s, the latest replaces the older.
- `robot` — a robot plays the real game with a human's latency on every tier: no death (`LIGHT_LANE_ROBOT_METERS=30000` for the full campaign).
- `runner` — jump, slide, lane change, fall.
- `runSave` — the run kept for Continue: kept, read at load, cleared, another format dropped (fake database and memory).
- `save` — a run saved then read back into another simulation plays on the same (tiers 2, 7, 21, a flight, the Sentinel, the shield, the magnet, a jump, a slide); every field saved; another format refused.
- `scores` — the 10 best scores, ranks, ties, surplus, old records (fake database and memory).
- `seed` — two runs with the same seed give the same track.
- `sentinel` — the Sentinel's strike and sweeps: what each does, how each is dodged; one more attack every 10 000 m.
- `static` — every file served is declared in `js/libBootstrap.json`, every declared file exists once, each class after the class it extends; every translation in the 4 languages.
- `testMode` — the `?test=` options, on the local host only.
- `wallet` — the coins kept across the runs: added up, read at load, written in order (fake database and memory).

## Tree

```
bench/                        Checks run in Node (bench/run.js)
├── lib/                      The game loaded in Node for the suites
└── suite/                    One file per suite: runner, collisions, enemies, Sentinel, bonus, generation, robot, scores, saves, gallery…
doc/                          Screenshots shown in this README
website/                      The application, served as it is
├── assets/                   Models and textures of the game
├── css/                      Shell, menu structure of the PWA core, the game's theme (lightLane.css)
├── icon/                     The standard icon set
├── js/
│   ├── engine/               Spipu3D 3D engine (copy of 3d-engine)
│   ├── lightLane/            The game: settings, scores, wallet, gallery, saved run, tuning, texts
│   │   ├── game/             The run: runner, track generation, obstacles and enemies, Sentinel, collisions, effects, camera, HUD, robot, test mode
│   │   └── menu/             Menu screens and modals: main menu, best scores, gallery, options, pause, game over
│   └── webapp/               PWA core: bootstrap, storage, settings, translations, inputs, menus (copy of 3d-engine)
└── lib/
    └── oswald/               Vendored Oswald font of the menus (SIL OFL 1.1 — own LICENSE.md + README.md)
```

## License

This program is distributed under the MIT License — see the [./LICENSE.md](./LICENSE.md) file, except:

* the `website/lib/oswald/` directory (the Oswald font of the menus), distributed under the SIL Open Font License 1.1, with its own LICENSE.md and attribution README.
