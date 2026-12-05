/**
 * The coins kept across every run on this device (user decision: they will buy bonuses later), in the `wallet` store of
 * the lightlane database ({id, key: 'coins', value}) and mirrored in memory (read without waiting: the menus' corner).
 * Every run pays in what its coin counter shows, doubled coins included, whatever its end (gameplay § 12). Writes are
 * chained: one at a time, each the total of the ones before. Without storage (a private window), the coins of the
 * session are kept in memory only.
 */
class LightLaneWallet {
    constructor() {
        this._database = null;
        this._coins    = 0;
        this._writing  = Promise.resolve();
    }

    /**
     * @param {AppDatabase|null} database - the opened database holding the store, null without storage
     */
    init(database) {
        this._database = database;

        return this;
    }

    /**
     * @returns {Promise<void>} the total read from the store
     */
    async load() {
        this._coins = 0;
        if (this._database === null) {
            return;
        }
        const record = (await this._database.getAllByIndex(LightLaneDatabaseSchema.WALLET, LightLaneDatabaseSchema.WALLET_BY_KEY, LightLaneWallet.COINS))[0];
        this._coins  = (((record !== undefined) && Number.isInteger(record.value) && (record.value >= 0)) ? record.value : 0);
    }

    /**
     * @returns {int} the coins kept
     */
    getCoins() {
        return this._coins;
    }

    /**
     * @param {int} coins - paid in (a run's)
     * @returns {Promise<void>} once the new total is kept (a write that fails is told in the console; the total of the
     *          session stays, and the next payment writes it)
     */
    add(coins) {
        if (coins <= 0) {
            return this._writing;
        }
        this._coins  += coins;
        const total   = this._coins;
        this._writing = this._writing.then(() => this._write(total));

        return this._writing;
    }

    async _write(total) {
        if (this._database === null) {
            return;
        }
        try {
            await this._database.upsert(LightLaneDatabaseSchema.WALLET, LightLaneDatabaseSchema.WALLET_BY_KEY, {key: LightLaneWallet.COINS, value: total});
        } catch (error) {
            console.warn('LightLaneWallet - coins not saved: ' + error.message);
        }
    }
}

// The record of the coins kept.
LightLaneWallet.COINS = 'coins';

const lightLaneWallet = new LightLaneWallet();
