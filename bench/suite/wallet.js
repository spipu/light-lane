/**
 * Wallet suite (gameplay § 12): the coins kept across the runs (LightLaneWallet) read in a vm.
 * - without storage: the coins of the session added up, nothing below 1 coin added;
 * - with a store (a stand-in for AppDatabase): the total read at load (a bad record read as 0), each payment written as
 *   the new total under the key 'coins', payments made at once written in their order, a write that fails keeps the
 *   session's total and the next payment writes it.
 */

const fs   = require('fs');
const path = require('path');
const vm   = require('vm');
const {Checker} = require('../lib/gameContext.js');

const WEBSITE_DIR = path.resolve(__dirname, '..', '..', 'website');

async function run() {
    const c   = new Checker();
    const ctx = vm.createContext({console: {warn: () => {}}, Object, Array, Error, Promise, Number});
    for (const file of ['js/webapp/appDatabaseSchema.js', 'js/webapp/appDatabaseUpgrade.js', 'js/lightLane/lightLaneDatabaseSchema.js', 'js/lightLane/lightLaneWallet.js']) {
        vm.runInContext(fs.readFileSync(path.join(WEBSITE_DIR, file), 'utf8'), ctx, {filename: file});
    }
    const Wallet = vm.runInContext('LightLaneWallet', ctx);

    const memory = new Wallet().init(null);
    await memory.load();
    await memory.add(12);
    await memory.add(0);
    await memory.add(-3);
    await memory.add(30);
    c.check('without storage: the session\'s coins added up, nothing for 0 or less', (memory.getCoins() === 42), String(memory.getCoins()));

    // AppDatabase's calls the wallet makes, on one record; `failing` makes its writes throw; every write kept in order.
    const store    = {record: null, failing: false, writes: []};
    const database = {
        getAllByIndex: async (storeName, indexName, value) => (((store.record !== null) && (store.record.key === value)) ? [store.record] : []),
        upsert: async (storeName, indexName, record) => {
            if (store.failing) {
                throw new Error('quota');
            }
            store.record = {id: 1, key: record.key, value: record.value};
            store.writes.push(record.value);
            return 1;
        }
    };
    store.record = {id: 1, key: 'coins', value: 100};
    const stored = new Wallet().init(database);
    await stored.load();
    c.check('store: the total read at load', (stored.getCoins() === 100));
    stored.add(5);
    stored.add(7);
    await stored.add(8);
    c.check('store: payments made at once written in order, each the new total under the key coins', ((store.writes.join(',') === '105,112,120') && (store.record.key === 'coins') && (stored.getCoins() === 120)), store.writes.join(','));
    store.failing = true;
    await stored.add(10);
    c.check('store: a write that fails keeps the session\'s total', ((stored.getCoins() === 130) && (store.record.value === 120)));
    store.failing = false;
    await stored.add(1);
    c.check('store: the next payment writes the whole total', (store.record.value === 131));
    store.record = {id: 1, key: 'coins', value: 'x'};
    const bad = new Wallet().init(database);
    await bad.load();
    c.check('store: a bad record read as 0', (bad.getCoins() === 0));

    return c.failures;
}

module.exports = {run};
