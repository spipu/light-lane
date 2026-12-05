/**
 * Run save suite (plan step 12c, Continue): the run under way kept (LightLaneRunSave) read in a vm.
 * - without storage: kept for the session, cleared;
 * - with a store (a stand-in for AppDatabase): the run read at load with its coins already banked, written under the key
 *   'run' with its format, the writes made at once done in their order (a save then a clear: nothing left), a record of
 *   another format deleted at load without a word, a write that fails keeps the session's run.
 */

const fs              = require('fs');
const path            = require('path');
const vm              = require('vm');
const {load, Checker} = require('../lib/gameContext.js');

const WEBSITE_DIR = path.resolve(__dirname, '..', '..', 'website');

async function run() {
    const c      = new Checker();
    const format = load().get('LightLaneSimulation').SAVE_FORMAT;
    const ctx    = vm.createContext({console: {warn: () => {}}, Object, Array, Error, Promise, Number, Date, LightLaneSimulation: {SAVE_FORMAT: format}});
    for (const file of ['js/webapp/appDatabaseSchema.js', 'js/webapp/appDatabaseUpgrade.js', 'js/lightLane/lightLaneDatabaseSchema.js', 'js/lightLane/lightLaneRunSave.js']) {
        vm.runInContext(fs.readFileSync(path.join(WEBSITE_DIR, file), 'utf8'), ctx, {filename: file});
    }
    const RunSave = vm.runInContext('LightLaneRunSave', ctx);
    const state   = {format: format, z: 1234.5, next: Infinity, none: null};

    const memory = new RunSave().init(null);
    await memory.load();
    c.check('without storage: nothing kept at first', !memory.has() && (memory.get() === null));
    await memory.save(state, 7);
    c.check('without storage: the run kept for the session', memory.has() && (memory.get().state === state) && (memory.get().banked === 7));
    await memory.clear();
    c.check('without storage: cleared', !memory.has());

    // AppDatabase's calls the run save makes, on one record; `failing` makes its writes throw; every write kept in order.
    const store    = {record: null, failing: false, writes: []};
    const database = {
        getAllByIndex: async (storeName, indexName, value) => (((store.record !== null) && (store.record.key === value)) ? [store.record] : []),
        upsert: async (storeName, indexName, record) => {
            if (store.failing) {
                throw new Error('quota');
            }
            store.record = Object.assign({id: 1}, record);
            store.writes.push('save ' + storeName);
            return 1;
        },
        clear: async (storeName) => {
            store.record = null;
            store.writes.push('clear ' + storeName);
        }
    };
    store.record = {id: 1, key: 'run', format: format, state: state, banked: 12, date: '2026-12-05T10:00:00.000Z'};
    const stored = new RunSave().init(database);
    await stored.load();
    c.check('store: the run read at load, its coins banked', stored.has() && (stored.get().state.z === 1234.5) && (stored.get().banked === 12));
    await stored.save(state, 20);
    c.check(
        'store: written under the key run with its format, its coins banked and its date',
        (store.record.key === 'run') && (store.record.format === format) && (store.record.banked === 20) && (store.record.state.next === Infinity) && (typeof store.record.date === 'string')
    );
    stored.save(state, 21);
    await stored.clear();
    c.check(
        'store: a save then a clear asked at once: done in order, nothing left',
        (store.writes.slice(-2).join(',') === 'save run,clear run') && (store.record === null) && !stored.has(),
        store.writes.join(',')
    );

    store.writes.length = 0;
    store.record = {id: 1, key: 'run', format: (format + 1), state: state, banked: 3};
    const old = new RunSave().init(database);
    await old.load();
    await old.clear();
    c.check('store: a record of another format deleted at load, nothing kept', !old.has() && (store.record === null) && (store.writes[0] === 'clear run'), store.writes.join(','));

    store.failing = true;
    const failing = new RunSave().init(database);
    await failing.save(state, 4);
    c.check('store: a write that fails keeps the session\'s run', failing.has() && (store.record === null));

    return c.failures;
}

module.exports = {run};
