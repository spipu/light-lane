/**
 * Save suite (plan step 12c, Continue): the run saved by LightLaneSimulation.writeState(), cloned as IndexedDB clones it
 * (structuredClone), read back by readState() into a new simulation; both then played with the same orders (the robot's,
 * given by the first one) stay the same, step after step. Cases: tiers 2, 7 and 21 under way, a flight, a Sentinel's pass,
 * the shield, the magnet pulling coins, a jump, a slide. Each class saves every field it has, but its working ones
 * (a field added later and not saved fails here). A save of another format, or naming a pattern this version does not
 * know, is refused and leaves the simulation as it was.
 */

const util            = require('util');
const {load, Checker} = require('../lib/gameContext.js');

const STEPS_AFTER = 5000;
const COMPARE     = 250;
const MAX_STEPS   = 120 * 120;
const FRAME       = 0.05;

// Per class: the fields saved as objects by the class itself, and the working ones not saved.
const FIELDS = {
    LightLaneSimulation:     {objects: ['previous', 'bonusLeft', 'bonusStart', 'score', 'runner', 'generator', 'sentinel'],
        working: ['events', 'pending', 'sweep', 'before', 'reach', 'standing']},
    LightLaneRunner:         {objects: [], working: ['world']},
    LightLaneRunScore:       {objects: [], working: []},
    LightLaneEntity:         {objects: ['box', 'prevBox'], working: []},
    LightLaneSentinel:       {objects: ['random', 'attacks'], working: []},
    LightLaneTrackGenerator: {objects: ['random', 'zoneRandom', 'active', 'recent', 'zones', 'imposed', 'sections', 'sentinels', 'flights', 'encounters'],
        working: ['occupancy', 'pool', 'spareSections', 'spareEncounters', 'spareSentinels', 'spareFlights', 'placements', 'placementCount', 'row', 'probe']},
};

function run() {
    const game       = load();
    const Simulation = game.get('LightLaneSimulation');
    const Robot      = game.get('LightLaneRobot');
    const c          = new Checker();

    checkFields(game, c);

    const cases = [
        {label: 'tier 2 under way', options: {seed: 11, tier: 2}, when: (sim) => (sim.getRunTime() > 20)},
        {label: 'tier 7 under way', options: {seed: 12, tier: 7}, when: (sim) => (sim.getRunTime() > 20)},
        {label: 'tier 21 under way', options: {seed: 13, tier: 21}, when: (sim) => (sim.getRunTime() > 15)},
        {label: 'a flight under way', options: {seed: 14, tier: 2, bonus: 'flight'}, when: (sim) => (sim.getRunner().getFlightTime() > 1.5)},
        {label: 'a Sentinel\'s pass under way', options: {seed: 15, tier: 7}, when: (sim) => (sim.getSentinel().isActive() && (sim.getSentinel().getAttack() !== null))},
        {label: 'the shield on', options: {seed: 16, tier: 3, bonus: 'shield'}, when: (sim) => sim.isBonusOn('shield')},
        {label: 'the magnet pulling coins', options: {seed: 17, tier: 2, bonus: 'magnet'},
            when: (sim) => sim.getTrack().getActive().some((entity) => (entity.isPulled() && !entity.isTaken()))},
        {label: 'a jump under way', options: {seed: 18, tier: 4}, when: (sim) => ((sim.getRunTime() > 5) && sim.getRunner().isJumping())},
        {label: 'a slide under way', options: {seed: 19, tier: 4}, when: (sim) => ((sim.getRunTime() > 5) && sim.getRunner().isSliding())},
    ];
    for (const one of cases) {
        const sim   = new Simulation().newRun(Object.assign({shield: true}, one.options));
        const robot = new Robot().reset();
        const out   = [];
        let steps   = 0;
        while ((steps < MAX_STEPS) && ((sim.getState() !== Simulation.RUNNING) || !one.when(sim))) {
            play(sim, robot, out);
            steps++;
        }
        if (steps >= MAX_STEPS) {
            c.check(one.label + ': reached', false, 'not within ' + MAX_STEPS + ' steps');
            continue;
        }
        const saved = structuredClone(sim.writeState());
        const copy  = new Simulation();
        const read  = copy.readState(saved);
        const same  = (read && util.isDeepStrictEqual(copy.writeState(), sim.writeState()));
        let parted  = null;
        for (let i = 1; (i <= STEPS_AFTER) && (parted === null); i++) {
            out.length = 0;
            robot.update(sim, out);
            sim.advance(game.get('LightLaneTuning').STEP_SECONDS, out);
            copy.advance(game.get('LightLaneTuning').STEP_SECONDS, out);
            sim.getEvents().clear();
            copy.getEvents().clear();
            if (((i % COMPARE) === 0) && !util.isDeepStrictEqual(copy.writeState(), sim.writeState())) {
                parted = i;
            }
        }
        c.check(
            one.label + ' (z ' + sim.getZ().toFixed(0) + '): read back the same, then the same over ' + STEPS_AFTER + ' steps',
            (same && (parted === null)),
            ((!read) ? 'refused' : ((!same) ? 'not the same once read' : ('parted by step ' + parted)))
        );
    }

    // A frame-paced run saved mid-frame: the accumulator is kept.
    {
        const sim   = new Simulation().newRun({seed: 21, tier: 5, shield: true});
        const robot = new Robot().reset();
        const out   = [];
        for (let i = 0; i < 400; i++) {
            out.length = 0;
            robot.update(sim, out);
            sim.advance(FRAME * 0.73, out);
            sim.getEvents().clear();
        }
        const copy = new Simulation();
        copy.readState(structuredClone(sim.writeState()));
        for (let i = 0; i < 200; i++) {
            sim.advance(FRAME, []);
            copy.advance(FRAME, []);
        }
        c.check('frames: a run saved between two steps goes on the same', util.isDeepStrictEqual(copy.writeState(), sim.writeState()));
    }

    // Refused: another format, an unknown pattern, not an object; the simulation stays as it was.
    {
        const sim    = new Simulation().newRun({seed: 31, tier: 2});
        const target = new Simulation().newRun({seed: 32, tier: 6});
        for (let i = 0; i < 600; i++) {
            sim.advance(game.get('LightLaneTuning').STEP_SECONDS, []);
        }
        const before  = target.writeState();
        const other   = Object.assign(structuredClone(sim.writeState()), {format: (Simulation.SAVE_FORMAT + 1)});
        const unknown = structuredClone(sim.writeState());
        unknown.generator.encounters.push({z: 1e9, pattern: 'NoSuchPattern', bonus: null});
        c.check('refused: another format', (target.readState(other) === false) && util.isDeepStrictEqual(target.writeState(), before));
        c.check('refused: a pattern this version does not know', (target.readState(unknown) === false) && util.isDeepStrictEqual(target.writeState(), before));
        c.check('refused: null, not an object', (target.readState(null) === false) && (target.readState('run') === false) && util.isDeepStrictEqual(target.writeState(), before));
    }

    return c.failures;
}

function play(sim, robot, out) {
    out.length = 0;
    robot.update(sim, out);
    sim.advance(1 / 120, out);
    sim.getEvents().clear();
}

// Each class: every field is saved (plain, in SAVED, or as an object by the class) or working, never both.
function checkFields(game, c) {
    const sim       = new (game.get('LightLaneSimulation'))().newRun({seed: 1, tier: 2});
    const instances = {
        LightLaneSimulation:     sim,
        LightLaneRunner:         sim.getRunner(),
        LightLaneRunScore:       sim.getScore(),
        LightLaneEntity:         sim.getTrack().getActive()[0],
        LightLaneSentinel:       sim.getSentinel(),
        LightLaneTrackGenerator: sim.getTrack(),
    };
    for (const [name, instance] of Object.entries(instances)) {
        const fields  = Object.keys(instance).filter((key) => key.startsWith('_')).map((key) => key.slice(1)).sort();
        const saved   = game.get(name).SAVED;
        const listed  = [...saved, ...FIELDS[name].objects, ...FIELDS[name].working];
        const missing = fields.filter((field) => !listed.includes(field));
        const extra   = listed.filter((field) => !fields.includes(field));
        const twice   = listed.filter((field, i) => (listed.indexOf(field) !== i));
        c.check(
            'fields: ' + name + ' saves all its fields but its working ones',
            ((missing.length + extra.length + twice.length) === 0),
            'not listed: ' + missing.join(',') + '; unknown: ' + extra.join(',') + '; twice: ' + twice.join(',')
        );
    }
}

module.exports = {run};
