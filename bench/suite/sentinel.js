/**
 * Sentinel suite (gameplay § 7): a pass started on an empty track at a fixed speed, its three attacks written.
 * - strike: on the runner's lane, a shock; dodged by a lane change during the warning, nothing; jumping, a shock still;
 * - sweep low: a stumble standing, nothing jumping; sweep high: a stumble standing, nothing sliding;
 * - its pass: arrival, its attacks every SENTINEL_ATTACK_STEP of its presence, departure; never two sweeps of the same
 *   height in a row when drawn;
 * - its attacks by distance (3, one more every 10 000 m, 6 at most), its presence lengthened as much, all its attacks
 *   played, none cut by the next.
 */

const {load, Checker} = require('../lib/gameContext.js');

const SPEED = 15;

function run() {
    const game       = load();
    const Simulation = game.get('LightLaneSimulation');
    const Sentinel   = game.get('LightLaneSentinel');
    const Tuning     = game.get('LightLaneTuning');
    const c          = new Checker();
    const step       = Tuning.STEP_SECONDS;
    const Difficulty = game.get('LightLaneDifficulty');
    const first      = (Tuning.SENTINEL_ARRIVE + Sentinel.attackTime(0));

    /**
     * A pass with its attacks set; orders at times since its start ({time, order}). Returns the death and stumbles.
     */
    const pass = (attacks, orders, z = 0) => {
        const sim = new Simulation().newRun({seed: 1, track: [], speed: SPEED});
        while (sim.getState() !== Simulation.RUNNING) {
            sim.advance(step, []);
        }
        const sentinel = sim.getSentinel();
        sentinel.start(sim.getX(), z);
        attacks.forEach((type, i) => {
            sentinel._attacks[i] = type;
        });
        const out = [];
        let next  = 0;
        let time  = 0;
        let stumbles = 0;
        let announced = 0;
        while ((sim.getState() === Simulation.RUNNING) && sentinel.isActive() && (time < 20)) {
            out.length = 0;
            if ((next < orders.length) && (time >= orders[next].time)) {
                out.push(orders[next++].order);
            }
            sim.advance(step, out);
            time += step;
            const events = sim.getEvents();
            for (let k = 0; k < events.getCount(); k++) {
                stumbles  += ((events.get(k).type === 'stumble') ? 1 : 0);
                announced += ((events.get(k).type === 'announce') ? 1 : 0);
            }
            events.clear();
        }

        return {death: sim.getDeath(), stumbles: stumbles, over: !sentinel.isActive(), announced: announced, time: time};
    };
    const fire  = (first + Tuning.STRIKE_WARN);
    // The ray reaches the runner SWEEP_AHEAD / SWEEP_SPEED after its warning.
    const reach = (first + Tuning.SWEEP_WARN + (Tuning.SWEEP_AHEAD / Tuning.SWEEP_SPEED));
    const none  = [null, null, null];
    const only  = (type) => [type, null, null];

    c.check('a pass without attack: arrives, stays, leaves', pass(none, []).over);
    c.check('strike on the runner\'s lane: shock', (pass(only(Sentinel.STRIKE), []).death === 'shock'));
    c.check('strike dodged by a lane change during its warning: nothing', (pass(only(Sentinel.STRIKE), [{time: (fire - 0.5), order: 'left'}]).death === null));
    c.check('strike, jumping: shock (any height)', (pass(only(Sentinel.STRIKE), [{time: (fire - 0.2), order: 'jump'}]).death === 'shock'));
    const low = pass(only(Sentinel.SWEEP_LOW), []);
    c.check('sweep low, standing: a stumble', ((low.death === null) && (low.stumbles === 1)), JSON.stringify(low));
    const jumped = pass(only(Sentinel.SWEEP_LOW), [{time: (reach - (Tuning.JUMP_TIME / 2)), order: 'jump'}]);
    c.check('sweep low, jumped: nothing', ((jumped.death === null) && (jumped.stumbles === 0)), JSON.stringify(jumped));
    const high = pass(only(Sentinel.SWEEP_HIGH), []);
    c.check('sweep high, standing: a stumble', ((high.death === null) && (high.stumbles === 1)), JSON.stringify(high));
    const slid = pass(only(Sentinel.SWEEP_HIGH), [{time: (reach - (Tuning.SLIDE_TIME / 2)), order: 'slide'}]);
    c.check('sweep high, slid under: nothing', ((slid.death === null) && (slid.stumbles === 0)), JSON.stringify(slid));
    const twice = pass([Sentinel.SWEEP_LOW, Sentinel.SWEEP_LOW, null], []);
    c.check('two sweeps a pass: two stumbles, the second while fragile kills', (twice.death === 'trip'), JSON.stringify(twice));

    // Drawn attacks: strike about half the time, never two sweeps of the same height in a row.
    const sentinel = new Sentinel().reset(7);
    let strikes   = 0;
    let total     = 0;
    let repeats   = 0;
    let lastSweep = null;
    for (let k = 0; k < 2000; k++) {
        sentinel.start(0);
        for (const type of sentinel._attacks.slice(0, sentinel.getAttackCount())) {
            total++;
            if (type === Sentinel.STRIKE) {
                strikes++;
                continue;
            }
            repeats  += ((type === lastSweep) ? 1 : 0);
            lastSweep = type;
        }
    }
    c.check('drawn: strikes about ' + Tuning.STRIKE_CHANCE, (Math.abs((strikes / total) - Tuning.STRIKE_CHANCE) < 0.03), (strikes / total).toFixed(3));
    c.check('drawn: never two sweeps of the same height in a row', (repeats === 0), repeats + ' repeated');

    // Its attacks by distance (gameplay § 7.1, user decision): 3, one more every 10 000 m, 6 at most.
    const counts = [9999, 10000, 19999, 20000, 30000, 50000].map((z) => Difficulty.sentinelAttacks(z));
    c.check('attacks by distance: 3 / 4 / 4 / 5 / 6 / 6 at 9 999 / 10 000 / 19 999 / 20 000 / 30 000 / 50 000 m', (counts.join(' ') === '3 4 4 5 6 6'), counts.join(' '));
    // The attacks' times: a strike (warning, column, trace) over before the next attack and before its presence ends, for
    // each number of attacks.
    const strike = (Tuning.STRIKE_WARN + Tuning.STRIKE_TIME + Tuning.STRIKE_TRACE);
    for (let count = Tuning.SENTINEL_ATTACKS_BASE; count <= Tuning.SENTINEL_ATTACKS_MAX; count++) {
        const z        = ((count - Tuning.SENTINEL_ATTACKS_BASE) * Tuning.SENTINEL_ATTACKS_EVERY);
        const ship     = new Sentinel().reset(3);
        ship.start(0, z);
        const times    = [...Array(count).keys()].map((i) => Sentinel.attackTime(i));
        const spaced   = times.every((t, i) => ((i === 0) || ((t - times[i - 1]) >= (strike - 1e-9))));
        const presence = (Tuning.SENTINEL_PRESENT + ((count - Tuning.SENTINEL_ATTACKS_BASE) * Tuning.SENTINEL_ATTACK_STEP));
        c.check(
            count + ' attacks: presence ' + presence.toFixed(2) + ' s, none cut by the next, the last over within it',
            ((ship.getAttackCount() === count) && (Math.abs(ship.getPresence() - presence) < 1e-9) && spaced && ((times[count - 1] + strike) < presence)),
            times.map((t) => t.toFixed(2)).join(', ') + ' s'
        );
        // Played: every attack announced, the pass over after its arrival, presence and departure (sweeps low jumped
        // over would need a script: written as nothing, each attack is only announced).
        const played = pass(Array(count).fill(null), [], z);
        const total  = (Tuning.SENTINEL_ARRIVE + presence + Tuning.SENTINEL_LEAVE_TIME);
        c.check(
            count + ' attacks: all announced, the pass over in ' + total.toFixed(2) + ' s',
            (played.over && (played.announced === count) && (Math.abs(played.time - total) < (2 * step))),
            played.announced + ' announced, ' + played.time.toFixed(3) + ' s'
        );
    }

    return c.failures;
}

module.exports = {run};
