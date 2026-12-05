/**
 * Bonus suite (gameplay § 11.2): a bonus laid before the runner on an empty or written track at a fixed speed, picked up,
 * then played out.
 * - double score: the distance, the coins' points and the coins' count twice for its time, then once;
 * - magnet: a coin of the next lane flies to the runner, one two lanes away does not;
 * - shield: an element met from the front shatters (no death), from the side the lane change goes back (no stumble), a
 *   strike and a sweep are taken, a fall is not; invulnerable SHIELD_INVULNERABLE after; gone after its time unused;
 * - jump boots: jumps of JUMP_HEIGHT_BOOTS for its time, then of JUMP_HEIGHT;
 * - flight: the feet's profile, collisions off above FLIGHT_SAFE (0.32 to 5.37 s), a block under it flown over, jumps
 *   and slides dropped, lane changes kept;
 * - the test mode's bonus type: every bonus of that type where it can be laid; a flight's line of coins, its landing.
 */

const {load, Checker} = require('../lib/gameContext.js');

const SPEED = 15;

function run() {
    const game       = load();
    const Simulation = game.get('LightLaneSimulation');
    const Sentinel   = game.get('LightLaneSentinel');
    const Tuning     = game.get('LightLaneTuning');
    const Generator  = game.get('LightLaneTrackGenerator');
    const Entity     = game.get('LightLaneEntity');
    const c          = new Checker();
    const step       = Tuning.STEP_SECONDS;

    // A run past its countdown on written rows (none: an empty track).
    const start = (track = []) => {
        const sim = new Simulation().newRun({seed: 1, track: track.map((id) => ({id: id, mirror: false, offset: 0})), speed: SPEED});
        while (sim.getState() !== Simulation.RUNNING) {
            sim.advance(step, []);
        }
        sim.getEvents().clear();
        return sim;
    };
    // An entity laid `ahead` metres before the runner.
    const bonus = (sim, type, ahead, lane = 0) => sim.getTrack()._take().setBonus(type, lane, (sim.getZ() + ahead));
    const coin  = (sim, ahead, lane) => sim.getTrack()._take().setCoin(lane, Tuning.COIN_HEIGHT, (sim.getZ() + ahead));
    // Played for `seconds` (orders at times from now), events counted, the feet's highest point, a probe each step.
    const play = (sim, seconds, orders = [], probe = null) => {
        const out    = {events: {}, top: 0, time: 0};
        const queue  = [...orders];
        const buffer = [];
        while ((out.time < (seconds - 1e-9)) && (sim.getState() === Simulation.RUNNING)) {
            buffer.length = 0;
            while ((queue.length > 0) && (out.time >= queue[0].time)) {
                buffer.push(queue.shift().order);
            }
            sim.advance(step, buffer);
            out.time += step;
            out.top   = Math.max(out.top, sim.getY());
            const events = sim.getEvents();
            for (let k = 0; k < events.getCount(); k++) {
                const type = events.get(k).type;
                out.events[type] = ((out.events[type] ?? 0) + 1);
            }
            events.clear();
            if (probe !== null) {
                probe(sim, out.time);
            }
        }
        return out;
    };
    // The time to cover `metres` at SPEED.
    const reach = (metres) => (metres / SPEED);

    // --- Double score ---
    {
        const sim = start();
        bonus(sim, 'double', 5);
        play(sim, reach(6));
        const on    = sim.isBonusOn('double');
        const from  = sim.getScore().getScore();
        const count = sim.getScore().getCoins();
        const z0    = sim.getZ();
        coin(sim, 3, 0);
        play(sim, 1);
        const gained = (sim.getScore().getScore() - from);
        const metres = (sim.getZ() - z0);
        c.check('double score: picked up, on', on);
        c.check('double score: a metre and a coin count twice', (Math.abs(gained - ((2 * metres) + (2 * Tuning.COIN_POINTS))) <= 2), gained + ' points for ' + metres.toFixed(1) + ' m and a coin');
        c.check('double score: a coin counts as two coins', ((sim.getScore().getCoins() - count) === 2));
        const left = play(sim, Tuning.BONUS_TIME.double);
        c.check('double score: over after its time, said once', (!sim.isBonusOn('double') && (left.events.bonusEnd === 1)));
        const after  = sim.getScore().getScore();
        const coins  = sim.getScore().getCoins();
        const z1     = sim.getZ();
        coin(sim, 3, 0);
        play(sim, 1);
        c.check('double score: then once (a metre, a coin)', ((Math.abs((sim.getScore().getScore() - after) - ((sim.getZ() - z1) + Tuning.COIN_POINTS)) <= 1) && ((sim.getScore().getCoins() - coins) === 1)));
    }

    // --- Magnet ---
    {
        const sim = start();
        bonus(sim, 'magnet', 2);
        play(sim, reach(3));
        const near = coin(sim, 10, -1);
        const far  = coin(sim, 10, 2);
        const run  = play(sim, 1);
        c.check('magnet: a coin of the next lane flies in and is picked up', (sim.isBonusOn('magnet') && near.isTaken() && (run.events.coin === 1)));
        c.check('magnet: a coin two lanes away stays', (!far.isTaken() && !far.isPulled()));
    }

    // --- Shield ---
    {
        // Front: a block (. B6 .) met head on shatters, no death; the shield gone, invulnerable a while.
        const sim   = start(['N1']);
        bonus(sim, 'shield', 5);
        const block = sim.getTrack().getActive().find((e) => (e.getKind() === Entity.BLOCK));
        let invulnerable = 0;
        let shattered    = false;
        // Read while it is on the track (retired, an entity is reset for its pool).
        const run   = play(sim, reach(Tuning.FIRST_ROW + 30), [], (s) => {
            invulnerable += ((s.isInvulnerable()) ? step : 0);
            shattered     = (shattered || block.isShattered());
        });
        c.check('shield, front: the block shatters, the runner lives', ((sim.getDeath() === null) && shattered && (run.events.shatter === 1) && (run.events.shieldHit === 1)));
        c.check('shield: gone once hit', !sim.isBonusOn('shield'));
        c.check('shield: invulnerable ' + Tuning.SHIELD_INVULNERABLE + ' s after', (Math.abs(invulnerable - Tuning.SHIELD_INVULNERABLE) <= (2 * step)), invulnerable.toFixed(3) + ' s');
    }
    {
        // Side: on lane −1, a lane change into the block beside: it goes back, the block stays, no stumble.
        const sim   = start(['N1']);
        play(sim, 0.1, [{time: 0, order: 'left'}]);
        bonus(sim, 'shield', 3, -1);
        // The lane change starts once the runner is along the block (from its front + 1 m).
        const along = ((Tuning.FIRST_ROW + 1) - sim.getZ());
        const run   = play(sim, (reach(along) + 1), [{time: reach(along), order: 'right'}]);
        const block = sim.getTrack().getActive().find((e) => (e.getKind() === Entity.BLOCK));
        c.check(
            'shield, side: back on its lane, the block stays, no stumble',
            ((sim.getDeath() === null) && (sim.getRunner().getLane() === -1) && !block.isShattered() && ((run.events.stumble ?? 0) === 0) && (run.events.shieldHit === 1)),
            'lane ' + sim.getRunner().getLane()
        );
    }
    {
        // A strike, then a sweep: both taken by the shield (the sweep in the invulnerable time after it would be too).
        const sim      = start();
        bonus(sim, 'shield', 3);
        play(sim, reach(4));
        const sentinel = sim.getSentinel();
        sentinel.start(sim.getX());
        sentinel._attacks[0] = Sentinel.STRIKE;
        sentinel._attacks[1] = null;
        sentinel._attacks[2] = null;
        const run = play(sim, 6);
        c.check('shield: a strike taken', ((sim.getDeath() === null) && (run.events.shieldHit === 1)));
    }
    {
        const sim      = start();
        bonus(sim, 'shield', 3);
        play(sim, reach(4));
        const sentinel = sim.getSentinel();
        sentinel.start(sim.getX());
        sentinel._attacks[0] = Sentinel.SWEEP_HIGH;
        sentinel._attacks[1] = null;
        sentinel._attacks[2] = null;
        const run = play(sim, 6);
        c.check('shield: a sweep taken (no stumble)', ((sim.getDeath() === null) && ((run.events.stumble ?? 0) === 0) && (run.events.shieldHit === 1)));
    }
    {
        // A gap (. X3 .): a fall is not taken.
        const sim = start(['G2']);
        bonus(sim, 'shield', 5);
        play(sim, reach(Tuning.FIRST_ROW + 15));
        c.check('shield: a fall is not taken', (sim.getDeath() === 'fall'));
    }
    {
        const sim = start();
        bonus(sim, 'shield', 3);
        const run = play(sim, (reach(4) + Tuning.BONUS_TIME.shield));
        c.check('shield: gone after its time unused', (!sim.isBonusOn('shield') && (run.events.bonusEnd === 1)));
    }

    // --- Jump boots ---
    {
        const sim  = start();
        bonus(sim, 'boots', 3);
        play(sim, reach(4));
        const high = play(sim, 1.5, [{time: 0, order: 'jump'}]);
        play(sim, Tuning.BONUS_TIME.boots);
        const low  = play(sim, 1.5, [{time: 0, order: 'jump'}]);
        c.check(
            'jump boots: a jump of ' + Tuning.JUMP_HEIGHT_BOOTS + ' m, then of ' + Tuning.JUMP_HEIGHT + ' m after its time',
            ((Math.abs(high.top - Tuning.JUMP_HEIGHT_BOOTS) < 0.01) && (Math.abs(low.top - Tuning.JUMP_HEIGHT) < 0.01) && !sim.getRunner().hasBoots()),
            high.top.toFixed(3) + ' m, ' + low.top.toFixed(3) + ' m'
        );
    }

    // --- Flight ---
    {
        const sim     = start();
        bonus(sim, 'flight', 5);
        play(sim, reach(2));
        // From the step it was picked up: the feet's profile, the time above FLIGHT_SAFE.
        const samples = [];
        let picked    = null;
        let first     = null;
        let last      = null;
        const flown   = play(sim, (Tuning.BONUS_TIME.flight + 0.5), [{time: 1.0, order: 'jump'}, {time: 1.5, order: 'slide'}, {time: 2.0, order: 'left'}], (s, t) => {
            if ((picked === null) && s.isBonusOn('flight')) {
                picked = (t - step);
            }
            if (picked === null) {
                return;
            }
            const since = (t - picked);
            samples.push([since, s.getY()]);
            if (s.getY() > Tuning.FLIGHT_SAFE) {
                first = ((first === null) ? since : first);
                last  = since;
            }
        });
        const at = (time) => samples.reduce((best, sample) => ((Math.abs(sample[0] - time) < Math.abs(best[0] - time)) ? sample : best))[1];
        c.check('flight: picked up', (picked !== null));
        c.check(
            'flight: feet ' + Tuning.FLIGHT_HEIGHT + ' m from ' + Tuning.FLIGHT_RISE + ' s to ' + Tuning.FLIGHT_DESCENT + ' s, on the ground at ' + Tuning.FLIGHT_LAND + ' s',
            ((Math.abs(at(Tuning.FLIGHT_RISE + step) - Tuning.FLIGHT_HEIGHT) < 0.01) && (Math.abs(at(3) - Tuning.FLIGHT_HEIGHT) < 1e-9) && (at(Tuning.FLIGHT_LAND + (2 * step)) === 0)),
            at(Tuning.FLIGHT_RISE + step).toFixed(3) + ' / ' + at(3) + ' / ' + at(Tuning.FLIGHT_LAND + (2 * step))
        );
        c.check('flight: above ' + Tuning.FLIGHT_SAFE + ' m from 0.32 s to 5.37 s', ((first !== null) && (Math.abs(first - 0.32) < 0.02) && (Math.abs(last - 5.37) < 0.02)), first.toFixed(3) + ' → ' + last.toFixed(3) + ' s');
        c.check('flight: jumps and slides dropped, a lane change kept', (((flown.events.jump ?? 0) === 0) && ((flown.events.slide ?? 0) === 0) && (sim.getRunner().getLane() === -1)));
        c.check('flight: over after its time', (!sim.isBonusOn('flight') && (flown.events.bonusEnd === 1)));
    }
    {
        // A block under the flight (. B6 . at FIRST_ROW): flown over.
        const sim = start(['N1']);
        bonus(sim, 'flight', 5);
        play(sim, reach(Tuning.FIRST_ROW + 10));
        c.check('flight: a block under it flown over', (sim.getDeath() === null));
    }

    // --- The test mode's bonus type, a flight's line of coins and its landing (generation § 7.1) ---
    {
        const generator = new Generator().lockTier(2).setBonusType('flight').reset(5, 0, null);
        const types     = new Map();
        const seen      = new Set();
        let flights     = 0;
        let lines       = 0;
        let landing     = 0;
        for (let z = 0; z < 20000; z += 5) {
            generator.update(z);
            for (const entity of generator.getActive()) {
                if (seen.has(entity.getSerial())) {
                    continue;
                }
                seen.add(entity.getSerial());
                if (entity.getKind() === Entity.BONUS) {
                    types.set(entity.getCode(), ((types.get(entity.getCode()) ?? 0) + 1));
                }
            }
            for (const flight of generator._flights) {
                if (seen.has('flight ' + flight.z)) {
                    continue;
                }
                seen.add('flight ' + flight.z);
                flights++;
                const air = generator.getActive().filter((e) => ((e.getKind() === Entity.COIN) && (e.getY() === Tuning.FLIGHT_COIN_HEIGHT) && (e.getZ() > flight.z) && (e.getZ() < flight.landTo)));
                lines += ((air.length === Tuning.FLIGHT_COINS) ? 1 : 0);
            }
            for (const flight of generator._flights) {
                for (const entity of generator.getActive()) {
                    if (entity.isObstacle() && (entity.getZ() < flight.landTo) && (entity.getEnd() > flight.landFrom)) {
                        landing++;
                    }
                }
            }
        }
        const others = [...types.keys()].filter((type) => (type !== 'flight'));
        c.check('bonus:flight: flights laid, the others only where one cannot be flown', ((types.get('flight') > 0) && (flights === types.get('flight'))), JSON.stringify(Object.fromEntries(types)) + ', others: ' + others.join(' '));
        c.check('a flight: its line of ' + Tuning.FLIGHT_COINS + ' coins at ' + Tuning.FLIGHT_COIN_HEIGHT + ' m', (lines === flights), lines + ' of ' + flights);
        c.check('a flight: nothing on its landing', (landing === 0), landing + ' found');
    }

    return c.failures;
}

module.exports = {run};
